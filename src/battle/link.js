import { Peer } from 'peerjs';
import { normalizeRoomCode } from './room-code.js';
import { validBattleToken } from './session.js';

const PROTOCOL = 'hyperslide3d-battle-v5';
const SIGNAL_MS = 10_000;
const CHANNEL_MS = 20_000;
const RETRY_MS = 1_500;
const HEARTBEAT_MS = 2_000;
const STALE_MS = 12_000;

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

function waitFor(signal, timeout, timeoutType, subscribe) {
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

function waitForPeer(peer, signal) {
  return waitFor(signal, SIGNAL_MS, 'signaling-timeout', (open, fail) => {
    peer.on('open', open);
    peer.on('error', fail);
    return () => { peer.off('open', open); peer.off('error', fail); };
  });
}

function newPeer(id) {
  return id ? new Peer(id, options()) : new Peer(options());
}

async function openWire(peer, channel, signal) {
  if (!channel) throw connectionError('channel-error');
  const inbox = [];
  let receiver;
  let ended = false;
  let heartbeat;
  let lastHeard = Date.now();
  let resolveClosed;
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  function close() {
    if (ended) return;
    ended = true;
    clearInterval(heartbeat);
    signal.removeEventListener('abort', close);
    channel.close();
    resolveClosed();
  }
  channel.on('data', message => {
    lastHeard = Date.now();
    if (message?.type === 'ping') send({ type: 'pong' });
    else if (message?.type !== 'pong') {
      if (receiver) receiver(message);
      else if (inbox.length < 32) inbox.push(message);
    }
  });
  function send(message) {
    if (!ended && channel.open) channel.send(message);
  }
  try {
    if (!channel.open) {
      await waitFor(signal, CHANNEL_MS, 'channel-timeout', (open, fail) => {
        const onClose = () => fail(connectionError('channel-closed'));
        channel.on('open', open);
        channel.on('close', onClose);
        channel.on('error', fail);
        peer.on('error', fail);
        return () => {
          channel.off('open', open);
          channel.off('close', onClose);
          channel.off('error', fail);
          peer.off('error', fail);
        };
      });
    }
    signal.throwIfAborted();
    if (!channel.open) throw connectionError('channel-closed');
  } catch (error) {
    close();
    throw error;
  }
  channel.on('error', close);
  channel.on('close', close);
  signal.addEventListener('abort', close, { once: true });
  lastHeard = Date.now();
  heartbeat = setInterval(() => {
    if (Date.now() - lastHeard > STALE_MS) close();
    else send({ type: 'ping' });
  }, HEARTBEAT_MS);
  return {
    send, close, closed,
    listen(onMessage) {
      receiver = onMessage;
      inbox.splice(0).forEach(receiver);
    },
  };
}

const openOutgoing = (peer, id, signal) => openWire(peer, peer.connect(id, {
  reliable: true, serialization: 'json', metadata: { protocol: PROTOCOL },
}), signal);

function retryDelay(signal) {
  return new Promise(resolve => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, RETRY_MS);
    signal.addEventListener('abort', done, { once: true });
  });
}

const roomId = code => `${PROTOCOL}-room-${code}`;
const incompatible = error => ['browser-incompatible', 'invalid-key'].includes(error.type);

async function serveRoom(code, { signal, onChannel, onStatus }) {
  const peer = newPeer(roomId(code));
  const destroy = () => peer.destroy();
  signal.addEventListener('abort', destroy, { once: true });
  peer.on('connection', channel => {
    if (channel.metadata?.protocol !== PROTOCOL || signal.aborted) {
      channel.close();
      return;
    }
    openWire(peer, channel, signal).then(onChannel, () => {});
  });
  // Retain open data channels when only signaling drops.
  let recovering = false;
  const disconnected = () => {
    if (recovering || signal.aborted) return;
    onStatus(false);
    recovering = true;
    reconnect().finally(() => { recovering = false; });
  };
  async function reconnect() {
    while (!signal.aborted && !peer.destroyed) {
      await retryDelay(signal);
      if (signal.aborted || peer.destroyed) return;
      try {
        const ready = waitForPeer(peer, signal);
        peer.reconnect();
        await ready;
        if (!signal.aborted) onStatus(true);
        return;
      } catch {
        if (!peer.disconnected) peer.disconnect();
      }
    }
  }
  try {
    await waitForPeer(peer, signal);
    if (signal.aborted) return;
    onStatus(true);
    peer.on('disconnected', disconnected);
    await new Promise(resolve => peer.once('close', resolve));
    if (!signal.aborted) throw connectionError('disconnected');
  } finally {
    peer.off('disconnected', disconnected);
    signal.removeEventListener('abort', destroy);
    destroy();
  }
}

export async function hostBattleRoom(code, { signal, resuming, ...connection }) {
  const releaseDeadline = Date.now() + 25_000;
  let opened = false;
  while (!signal.aborted) {
    try {
      await serveRoom(code, {
        signal, ...connection,
        onStatus: online => {
          opened ||= online;
          connection.onStatus(online);
        },
      });
      return;
    } catch (error) {
      if (signal.aborted) return;
      if ((!resuming && !opened) || incompatible(error)
        || (!opened && error.type === 'unavailable-id' && Date.now() >= releaseDeadline)) throw error;
      connection.onStatus(false);
      await retryDelay(signal);
    }
  }
}

export async function joinBattleRoom(code, { signal, onChannel, onStatus, resuming, retryMissing }) {
  const firstDeadline = Date.now() + 35_000;
  let connectedBefore = resuming;
  while (!signal.aborted) {
    const peer = newPeer();
    const destroy = () => peer.destroy();
    signal.addEventListener('abort', destroy, { once: true });
    try {
      await waitForPeer(peer, signal);
      const wire = await openOutgoing(peer, roomId(code), signal);
      onChannel(wire, () => { connectedBefore = true; });
      await wire.closed;
    } catch (error) {
      if (signal.aborted) return;
      if (incompatible(error) || (!connectedBefore && !retryMissing && error.type === 'peer-unavailable')) throw error;
    } finally {
      signal.removeEventListener('abort', destroy);
      destroy();
    }
    if (signal.aborted) return;
    if (!connectedBefore && Date.now() >= firstDeadline) throw connectionError('channel-timeout');
    onStatus();
    await retryDelay(signal);
  }
}

function waitForOffer(wire, signal, type) {
  return waitFor(signal, SIGNAL_MS, 'channel-timeout', (open, fail) => {
    let listening = true;
    wire.listen(message => {
      if (listening && message?.type === type) queueMicrotask(() => { if (listening) open(message); });
    });
    wire.closed.then(() => { if (listening) fail(connectionError('channel-closed')); });
    return () => { listening = false; };
  });
}

export async function findQuickMatch({ difficulty, code, token, signal, onWaiting }) {
  const id = `${PROTOCOL}-queue-${difficulty}`;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const queue = newPeer(id);
    try {
      await waitForPeer(queue, signal);
    } catch (error) {
      queue.destroy();
      if (error.type !== 'unavailable-id') throw error;
      const guest = newPeer();
      try {
        await waitForPeer(guest, signal);
        const wire = await openOutgoing(guest, id, signal);
        const offer = waitForOffer(wire, signal, 'offer');
        wire.send({ type: 'queue-join', token });
        const { code: offeredCode } = await offer;
        if (typeof offeredCode !== 'string' || !offeredCode || normalizeRoomCode(offeredCode) !== offeredCode) {
          throw connectionError('channel-error');
        }
        wire.send({ type: 'offer-received' });
        // Give the acknowledgment time to leave the data channel.
        setTimeout(() => guest.destroy(), 800);
        return { code: offeredCode, token, host: false };
      } catch (joinError) {
        guest.destroy();
        if (signal.aborted || incompatible(joinError) || attempt === 7) throw joinError;
        await retryDelay(signal);
        continue;
      }
    }
    try {
      onWaiting();
      while (!signal.aborted) {
        const channel = await waitFor(signal, 0, '', (open, fail) => {
          const incoming = channel => {
            if (channel.metadata?.protocol === PROTOCOL) open(channel);
            else channel.close();
          };
          const offline = () => fail(connectionError('disconnected'));
          queue.on('connection', incoming);
          queue.on('disconnected', offline);
          return () => { queue.off('connection', incoming); queue.off('disconnected', offline); };
        });
        const refuse = other => other.close();
        queue.on('connection', refuse);
        let wire;
        try {
          wire = await openWire(queue, channel, signal);
          const { token: guestToken } = await waitForOffer(wire, signal, 'queue-join');
          if (!validBattleToken(guestToken)) continue;
          const received = waitForOffer(wire, signal, 'offer-received');
          wire.send({ type: 'offer', code });
          await received;
          return { code, token, host: true, guestToken };
        } catch (error) {
          if (signal.aborted || queue.disconnected) throw error;
        } finally {
          wire?.close();
          queue.off('connection', refuse);
        }
      }
    } finally {
      queue.destroy();
    }
  }
  throw connectionError('channel-timeout');
}
