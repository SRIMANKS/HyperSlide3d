import { DIFFICULTIES } from './catalog.js';
import { normalizeRoomCode } from './room-code.js';

const key = 'blox-battle-session-v2';

export function newBattleToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')).join('');
}

export function validBattleToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{32}$/.test(token);
}

export function loadBattleSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ['room', 'quick'].includes(saved.mode)
      && typeof saved.code === 'string' && saved.code && normalizeRoomCode(saved.code) === saved.code
      && validBattleToken(saved.token) && typeof saved.host === 'boolean'
      && (!saved.host || (Object.hasOwn(DIFFICULTIES, saved.difficulty) && saved.state))) return saved;
  } catch {
    // A session can still run in memory when browser storage is restricted.
  }
  return null;
}

export function saveBattleSession(session) {
  try {
    localStorage.setItem(key, JSON.stringify(session));
  } catch {
    // An open tab can still reconnect with its in-memory session.
  }
}

export function clearBattleSession(token) {
  try {
    if (JSON.parse(localStorage.getItem(key))?.token === token) localStorage.removeItem(key);
  } catch {
    // Browser storage can be unavailable.
  }
}
