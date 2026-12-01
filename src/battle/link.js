import { Peer } from 'peerjs';

const PROTOCOL = 'hyperslide3d-battle-v3';
const SIGNAL_MS = 12_000;
const CHANNEL_MS = 25_000;

function connectionError(type) {
  return Object.assign(new Error(type), { type });
}

function options() {
  const endpoint = import.meta.env.VITE_BATTLE_PEER_SERVER;
  const iceServers = import.meta.env.VITE_BATTLE_ICE_SERVERS;
  const url = endpoint ? new URL(endpoint) : null;
  return {
    ...(url && {
      host: url.hostname,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      path: url.pathname,
      secure: url.protocol === 'https:',
    }),
    ...(iceServers && { config: { iceServers: JSON.parse(iceServers) } }),
  };
}

function waitFor({ signal, timeout, timeoutType, subscribe }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const finish = (callback, value) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      unsubscribe();
      callback(value);
    };
    const fail = error => finish(reject, error);
    const abort = () => fail(signal.reason);
    const timer = timeout && setTimeout(() => fail(connectionError(timeoutType)), timeout);
    const unsubscribe = subscribe(value => finish(resolve, value), fail);
    signal.addEventListener('abort', abort, { once: true });
  });
}

function openPeer(id, signal) {
  const peer = id ? new Peer(id, options()) : new Peer(options());
  return waitFor({
    signal, timeout: SIGNAL_MS, timeoutType: 'signaling-timeout',
    subscribe(open, fail) {
      const connected = () => open(peer);
      peer.on('open', connected);
      peer.on('error', fail);
      return () => { peer.off('open', connected); peer.off('error', fail); };
    },
  }).catch(error => {
    peer.destroy();
    throw error;
  });
}

function makeLink(peer, channel, host, signal) {
  const inbox = [];
  let receiver;
  let closed;
  let ended = false;
  const handleClose = () => {
    if (ended) return;
    ended = true;
    signal.removeEventListener('abort', handleClose);
    peer.destroy();
    closed?.();
  };
  channel.on('data', data => {
    // Keep signaling until the opponent has sent game data. Either browser
    // can report its channel open before the other is finished negotiating.
    if (peer.open) peer.disconnect();
    if (receiver) receiver(data);
    else if (inbox.length < 32) inbox.push(data);
  });
  channel.on('close', handleClose);
  channel.on('error', handleClose);
  signal.addEventListener('abort', handleClose, { once: true });
  return {
    host,
    send(message) {
      if (!ended && channel.open) channel.send(message);
    },
    listen(onMessage, onClose) {
      receiver = onMessage;
      closed = onClose;
      if (ended) closed();
      else inbox.splice(0).forEach(receiver);
    },
    close() {
      signal.removeEventListener('abort', handleClose);
      closed = null;
      handleClose();
    },
  };
}

async function openChannel(peer, channel, host, signal) {
  if (!channel.open) {
    await waitFor({
      signal, timeout: CHANNEL_MS, timeoutType: 'channel-timeout',
      subscribe(open, fail) {
        const ended = () => fail(connectionError('channel-closed'));
        const onError = error => fail(error.type ? error : connectionError('channel-error'));
        channel.on('open', open);
        channel.on('close', ended);
        channel.on('error', onError);
        peer.on('error', onError);
        return () => {
          channel.off('open', open); channel.off('close', ended);
          channel.off('error', onError); peer.off('error', onError);
        };
      },
    });
  }
  signal.throwIfAborted();
  if (!channel.open) throw connectionError('channel-closed');
  return makeLink(peer, channel, host, signal);
}

function waitForOpponent(peer, mode, difficulty, signal) {
  return waitFor({
    signal,
    subscribe(open, fail) {
      const incoming = channel => {
        const data = channel.metadata;
        if (data?.protocol === PROTOCOL && data.mode === mode
          && (mode === 'room' || data.difficulty === difficulty)) open(channel);
        else channel.close();
      };
      const disconnected = () => fail(connectionError('disconnected'));
      peer.on('connection', incoming);
      peer.on('error', fail);
      peer.on('disconnected', disconnected);
      return () => {
        peer.off('connection', incoming); peer.off('error', fail); peer.off('disconnected', disconnected);
      };
    },
  });
}

async function hostMatch(peer, mode, difficulty, { signal, onWaiting, onConnecting }) {
  try {
    let retrying = false;
    for (;;) {
      const waiting = waitForOpponent(peer, mode, difficulty, signal);
      onWaiting(retrying);
      const channel = await waiting;
      const refuse = other => other.close();
      peer.on('connection', refuse);
      try {
        onConnecting();
        return await openChannel(peer, channel, true, signal);
      } catch (error) {
        channel.close();
        if (signal.aborted || peer.destroyed || peer.disconnected) throw error;
        retrying = true;
      } finally {
        peer.off('connection', refuse);
      }
    }
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

async function joinMatch(id, mode, difficulty, { signal, onConnecting }) {
  const peer = await openPeer(null, signal);
  try {
    const channel = peer.connect(id, {
      reliable: true,
      serialization: 'json',
      metadata: { protocol: PROTOCOL, mode, difficulty },
    });
    if (!channel) throw connectionError('channel-error');
    onConnecting();
    return await openChannel(peer, channel, false, signal);
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

export async function connectBattle({ mode, difficulty, code, ...connection }) {
  const { signal } = connection;
  if (mode === 'join') return joinMatch(`${PROTOCOL}-room-${code}`, 'room', difficulty, connection);
  if (mode === 'create') {
    const peer = await openPeer(`${PROTOCOL}-room-${code}`, signal);
    return hostMatch(peer, 'room', difficulty, connection);
  }

  const id = `${PROTOCOL}-queue-${difficulty}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let peer;
    try {
      peer = await openPeer(id, signal);
    } catch (error) {
      if (error.type !== 'unavailable-id') throw error;
      try {
        return await joinMatch(id, 'quick', difficulty, connection);
      } catch (joinError) {
        signal.throwIfAborted();
        if (attempt === 4) throw joinError;
      }
    }
    if (peer) {
      return hostMatch(peer, 'quick', difficulty, connection);
    }
    await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 700));
    signal.throwIfAborted();
  }
}
