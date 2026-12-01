import { Peer } from 'peerjs';

const PROTOCOL = 'hyperslide3d-battle-v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OPEN_MS = 12_000;

export function newRoomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), value =>
    CODE_ALPHABET[value % CODE_ALPHABET.length]).join('');
}

export function normalizeRoomCode(value) {
  const code = value.trim().toUpperCase().replaceAll('-', '');
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : '';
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

function waitFor({ signal, timeout, subscribe }) {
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
    const timer = timeout && setTimeout(() => fail(new Error('Connection timed out.')), timeout);
    const unsubscribe = subscribe(value => finish(resolve, value), fail);
    signal.addEventListener('abort', abort, { once: true });
  });
}

function openPeer(id, signal) {
  const peer = id ? new Peer(id, options()) : new Peer(options());
  return waitFor({
    signal, timeout: OPEN_MS,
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
    peer.destroy();
    closed?.();
  };
  channel.on('data', data => {
    if (receiver) receiver(data);
    else if (inbox.length < 32) inbox.push(data);
  });
  channel.on('close', handleClose);
  channel.on('error', handleClose);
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
    cancel: handleClose,
  };
}

async function openChannel(peer, channel, host, signal) {
  const link = makeLink(peer, channel, host, signal);
  if (!channel.open) {
    await waitFor({
      signal, timeout: OPEN_MS,
      subscribe(open, fail) {
        const ended = () => fail(new Error('The opponent did not connect.'));
        const onError = error => fail(error);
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
  signal.addEventListener('abort', link.cancel, { once: true });
  // The data channel stays open when signaling disconnects. This reopens the
  // public waiting slot for the next pair while the current match is played.
  peer.disconnect();
  return link;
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
      const disconnected = () => fail(new Error('Lost the connection to the lobby.'));
      peer.on('connection', incoming);
      peer.on('error', fail);
      peer.on('disconnected', disconnected);
      return () => {
        peer.off('connection', incoming); peer.off('error', fail); peer.off('disconnected', disconnected);
      };
    },
  });
}

async function hostMatch(peer, mode, difficulty, signal) {
  try {
    const channel = await waitForOpponent(peer, mode, difficulty, signal);
    const refuse = other => other.close();
    peer.on('connection', refuse);
    try {
      return await openChannel(peer, channel, true, signal);
    } finally {
      peer.off('connection', refuse);
    }
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

async function joinMatch(id, mode, difficulty, signal) {
  const peer = await openPeer(null, signal);
  try {
    const channel = peer.connect(id, {
      reliable: true,
      serialization: 'json',
      metadata: { protocol: PROTOCOL, mode, difficulty },
    });
    if (!channel) throw new Error('Could not open a connection.');
    return await openChannel(peer, channel, false, signal);
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

export async function connectBattle({ mode, difficulty, code, signal, onWaiting }) {
  if (mode === 'join') return joinMatch(`${PROTOCOL}-room-${code}`, 'room', difficulty, signal);
  if (mode === 'create') {
    const peer = await openPeer(`${PROTOCOL}-room-${code}`, signal);
    onWaiting();
    return hostMatch(peer, 'room', difficulty, signal);
  }

  const id = `${PROTOCOL}-queue-${difficulty}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let peer;
    try {
      peer = await openPeer(id, signal);
    } catch (error) {
      if (error.type !== 'unavailable-id') throw error;
      try {
        return await joinMatch(id, 'quick', difficulty, signal);
      } catch (joinError) {
        signal.throwIfAborted();
        if (attempt === 4) throw joinError;
      }
    }
    if (peer) {
      onWaiting();
      return hostMatch(peer, 'quick', difficulty, signal);
    }
    await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 700));
    signal.throwIfAborted();
  }
}
