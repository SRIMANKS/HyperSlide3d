import { scoreRun } from '../levels/run-score.js';
import { previewPuzzle } from '../puzzle/index.js';
import { hasEscaped, moveBlock, SIZE } from '../puzzle/rules.js';
import { DEEP_SLICE_VERSION } from '../puzzle/spec.js';
import { ROUND_COUNT, battleLevel, chooseRounds, isBattleLevel } from './catalog.js';
import { normalizeBattleProfile } from './profile.js';
import { validBattleToken } from './session.js';

export const ROOM_CAPACITY = 8;
const COUNTDOWN_MS = 3_000;
const BREAK_MS = 5_000;
const HANDSHAKE_MS = 10_000;
const phases = ['lobby', 'finding', 'round', 'result', 'complete'];

export function matchTotals(results, playerCount = 2) {
  const wins = Array(playerCount).fill(0);
  const scores = Array(playerCount).fill(0);
  for (const { winner, points } of results) {
    if (winner == null) continue;
    wins[winner] += 1;
    scores[winner] += points;
  }
  const ranking = wins.map((_, seat) => seat)
    .sort((a, b) => wins[b] - wins[a] || scores[b] - scores[a]);
  const [first, second] = ranking;
  const tied = wins[first] === wins[second] && scores[first] === scores[second];
  return { wins, scores, winner: first == null || tied ? null : first };
}

function verifiedBoard(level) {
  const layout = previewPuzzle(level);
  if (!layout.preflight?.passed || (level.version === DEEP_SLICE_VERSION && layout.depth !== level.par)) return null;
  return layout.board;
}

const positionsOf = board => board?.pieces.map(piece => piece.position) ?? null;

function restoreBoard(initial, positions) {
  if (!Array.isArray(positions) || positions.length !== initial.pieces.length || !positions.every(position =>
    Array.isArray(position) && position.length === 3
    && position.every(cell => Number.isInteger(cell) && cell >= -1 && cell <= SIZE))) return null;
  return {
    ...initial,
    pieces: initial.pieces.map((piece, index) => ({ ...piece, position: positions[index] })),
  };
}

function validState(state) {
  if (!phases.includes(state.phase) || !Array.isArray(state.players) || !state.players.length
    || state.players.length > ROOM_CAPACITY || !state.players.every(player => player && typeof player === 'object')
    || !Number.isInteger(state.player) || !state.players[state.player]
    || !Number.isSafeInteger(state.series) || !Number.isInteger(state.round) || state.round < -1 || state.round >= ROUND_COUNT
    || !Number.isFinite(state.now) || !Number.isFinite(state.startTime)
    || !Number.isFinite(state.deadline) || !Number.isFinite(state.nextRoundTime)) return false;
  const counts = value => Array.isArray(value) && value.length === state.players.length
    && value.every(count => Number.isSafeInteger(count) && count >= 0);
  return counts(state.moves) && Array.isArray(state.votes) && state.votes.length === state.players.length
    && Array.isArray(state.results) && state.results.length <= ROUND_COUNT && state.results.every(result =>
      result && counts(result.moves) && (result.winner == null ? result.points === 0 : Number.isInteger(result.winner) && state.players[result.winner]
        && Number.isInteger(result.points) && result.points >= 0 && result.points <= 100));
}

export class BattleMatch {
  constructor({ host, mode, difficulty, token, guestToken, profile, findLevel, onChange, onSave, onError, saved }) {
    Object.assign(this, { host, mode, difficulty, token, guestToken, findLevel, onChange, onSave, onError });
    this.profile = normalizeBattleProfile(profile);
    this.player = 0;
    this.phase = host ? 'lobby' : 'connecting';
    this.round = -1;
    this.series = 0;
    this.startTime = 0;
    this.deadline = 0;
    this.nextRoundTime = 0;
    this.results = [];
    this.moves = host ? [0] : [];
    this.votes = host ? [false] : [];
    this.players = [];
    this.boards = [];
    this.usedSeeds = [];
    this.channels = new Map();
    this.pending = [];
    this.disconnected = !host;
    if (host) {
      this.members = [{ token, ...this.profile }];
      if (saved) this.restore(saved);
      this.updateRoster();
    }
  }

  get board() {
    return this.boards[this.player];
  }

  start() {
    if (!this.host) return;
    if (this.phase === 'finding') this.selectLevel();
    else if (this.phase === 'round') this.setTimer(() => this.finishRound(null), this.deadline);
    else if (this.phase === 'result') this.setTimer(() => this.nextRound(), this.nextRoundTime);
    this.publish();
  }

  setTimer(callback, at) {
    clearTimeout(this.timer);
    this.timer = setTimeout(callback, Math.max(0, at - Date.now()));
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.roundSearch?.abort();
  }

  leave() {
    if (this.host) {
      for (const wire of this.channels.values()) wire.send({ type: 'ended', reason: 'host-left' });
    } else this.wire?.send({ type: 'leave' });
    this.stop();
  }

  setProfile(input) {
    const profile = normalizeBattleProfile(input);
    if (Object.keys(profile).every(key => this.profile[key] === profile[key])) return;
    this.profile = profile;
    if (this.host) {
      Object.assign(this.members[0], profile);
      this.publish();
    } else this.wire?.send({ type: 'profile', profile });
  }

  attach(wire, resuming) {
    if (this.stopped) {
      wire.close();
      return;
    }
    if (this.host) this.attachGuest(wire);
    else this.attachHost(wire, resuming);
  }

  attachGuest(wire) {
    let member;
    const admission = setTimeout(() => wire.close(), HANDSHAKE_MS);
    wire.closed.then(() => {
      clearTimeout(admission);
      if (!member || this.channels.get(member.token) !== wire) return;
      this.channels.delete(member.token);
      this.publish();
    });
    wire.listen(message => {
      if (this.stopped || !message || typeof message !== 'object') return;
      if (member) {
        if (this.channels.get(member.token) === wire) this.receiveAsHost(member, message);
        return;
      }
      if (message.type !== 'hello' || !validBattleToken(message.token)) return;
      const { token, profile } = message;
      const previous = this.members.find(player => player.token === token);
      const reason = token === this.token || previous?.left ? 'seat-unavailable'
        : this.mode === 'quick' && token !== this.guestToken ? 'room-full'
          : !previous && this.phase !== 'lobby' ? 'match-started'
            : !previous && this.members.length >= ROOM_CAPACITY ? 'room-full' : '';
      clearTimeout(admission);
      if (reason) {
        wire.send({ type: 'ended', reason });
        setTimeout(() => wire.close(), 500);
        return;
      }
      member = previous ?? { token };
      Object.assign(member, normalizeBattleProfile(profile));
      if (!previous) {
        this.members.push(member);
        this.moves.push(0);
        this.votes.push(false);
      }
      const replaced = this.channels.get(token);
      this.channels.set(token, wire);
      replaced?.send({ type: 'ended', reason: 'seat-replaced' });
      if (replaced) setTimeout(() => replaced.close(), 500);
      this.publish();
      if (this.mode === 'quick' && this.phase === 'lobby') this.startMatch();
    });
  }

  attachHost(wire, resuming) {
    this.wire = wire;
    let ready = false;
    const requestedAt = performance.now();
    const admission = setTimeout(() => wire.close(), HANDSHAKE_MS);
    wire.closed.then(() => {
      clearTimeout(admission);
      if (this.wire !== wire) return;
      this.wire = null;
      // The next snapshot includes all moves the host received.
      this.pending = [];
      this.disconnected = true;
      if (!this.stopped) this.onChange();
    });
    wire.listen(message => {
      if (this.stopped || this.wire !== wire) return;
      if (message?.type === 'ended') this.onError(message.reason);
      else if (message?.type === 'state') {
        if (!ready) this.oneWayMs = (performance.now() - requestedAt) / 2;
        if (!this.applyState(message)) return;
        if (!ready) {
          ready = true;
          clearTimeout(admission);
          resuming();
        }
        this.disconnected = false;
        this.onChange();
      }
    });
    wire.send({ type: 'hello', token: this.token, profile: this.profile });
  }

  updateRoster() {
    this.players = this.members.map(({ token, left, ...profile }, player) => ({
      ...profile, connected: !left && (player === 0 || this.channels.has(token)), left: Boolean(left),
    }));
  }

  state() {
    return {
      phase: this.phase, difficulty: this.difficulty, series: this.series, round: this.round,
      level: this.level, moves: this.moves, results: this.results, votes: this.votes,
      now: Date.now(), startTime: this.startTime, deadline: this.deadline, nextRoundTime: this.nextRoundTime,
    };
  }

  publish() {
    if (this.stopped) return;
    this.updateRoster();
    if (this.phase === 'complete' && this.connectedCount >= 2
      && this.players.every((member, seat) => !member.connected || this.votes[seat])) {
      this.series += 1;
      this.phase = 'lobby';
      this.startMatch();
      return;
    }
    const state = this.state();
    this.onSave?.({
      ...state, members: this.members, rounds: this.rounds, usedSeeds: this.usedSeeds,
      positions: this.boards.map(positionsOf),
    });
    for (const [player, member] of this.members.entries()) {
      this.sendState(player, this.channels.get(member.token), state);
    }
    this.onChange();
  }

  sendState(player, wire, state = this.state(), rejected) {
    wire?.send({ type: 'state', ...state, player, players: this.players, positions: positionsOf(this.boards[player]), rejected });
  }

  restore(saved) {
    const { members, difficulty, phase, series, round, rounds, level, moves, results, votes, usedSeeds,
      startTime, deadline, nextRoundTime, positions } = saved;
    if (!Array.isArray(members) || members[0]?.token !== this.token
      || !members.every(member => validBattleToken(member.token))
      || !validState({ ...saved, player: 0, players: members }) || difficulty !== this.difficulty
      || (phase !== 'lobby' && (!Array.isArray(rounds) || rounds.length !== ROUND_COUNT))
      || !Array.isArray(usedSeeds)) throw new Error('Invalid Battle save');
    if (level) {
      const initial = isBattleLevel(difficulty, level) && verifiedBoard(battleLevel(difficulty, level.seed, level.par));
      if (!initial || !Array.isArray(positions) || positions.length !== members.length) throw new Error('Invalid saved round');
      this.boards = positions.map(position => restoreBoard(initial, position));
      if (this.boards.some(board => !board)) throw new Error('Invalid saved board');
    } else if (['round', 'result', 'complete'].includes(phase)) throw new Error('Missing saved round');
    this.members = members.map(({ token, left, ...profile }) => ({ token, left, ...normalizeBattleProfile(profile) }));
    Object.assign(this.members[0], this.profile);
    Object.assign(this, { phase, series, round, rounds, level, moves, results, votes, usedSeeds, startTime, deadline, nextRoundTime });
  }

  applyState(state) {
    if (!validState(state)) return false;
    const receivedAt = Date.now();
    const { difficulty, level, phase, players, player, series, round, moves, results, votes } = state;
    const changedRound = series !== this.series || round !== this.round;
    let initial = changedRound ? null : this.initialBoard;
    if (level && !initial) {
      if (!isBattleLevel(difficulty, level)) return false;
      initial = verifiedBoard(battleLevel(difficulty, level.seed, level.par));
    }
    let board = initial && restoreBoard(initial, state.positions);
    if (['round', 'result', 'complete'].includes(phase) && !board) return false;
    if (phase === 'round' && !changedRound) {
      this.pending = this.pending.filter(move => move.n > moves[player] && !(move.n >= state.rejected));
      let applied = 0;
      for (const move of this.pending) {
        const next = moveBlock(board, move.id, move.axis, move.distance);
        if (!next) break;
        board = next;
        applied += 1;
      }
      this.pending.length = applied;
    } else this.pending = [];
    const unchanged = !changedRound && board && this.board && board.pieces.every((piece, index) =>
      piece.position.every((cell, axis) => cell === this.board.pieces[index].position[axis]));
    if (unchanged) board = this.board;
    if (this.disconnected || changedRound || phase !== this.phase) this.clockOffset = receivedAt - state.now - this.oneWayMs;
    this.initialBoard = initial;
    this.boards = [];
    this.boards[player] = board;
    Object.assign(this, { difficulty, level, phase, player, series, round, moves, results, votes });
    this.players = players.map(value => ({
      ...normalizeBattleProfile(value), connected: value.connected === true, left: value.left === true,
    }));
    this.startTime = state.startTime + this.clockOffset;
    this.deadline = state.deadline + this.clockOffset;
    this.nextRoundTime = state.nextRoundTime + this.clockOffset;
    return true;
  }

  get connectedCount() {
    return this.players.filter(player => player.connected).length;
  }

  startMatch() {
    if (!this.host || this.phase !== 'lobby' || this.connectedCount < 2) return;
    if (this.series > 0) {
      this.members = this.members.filter(member => member.token === this.token || this.channels.has(member.token));
    }
    this.rounds = chooseRounds(this.difficulty, this.usedSeeds);
    this.round = -1;
    this.results = [];
    this.votes = this.members.map(() => false);
    this.nextRound();
  }

  nextRound() {
    this.round += 1;
    this.level = null;
    this.boards = [];
    this.moves = this.members.map(() => 0);
    this.phase = 'finding';
    this.publish();
    this.selectLevel();
  }

  selectLevel() {
    const fallback = battleLevel(this.difficulty, this.rounds[this.round]);
    const announce = level => {
      const board = verifiedBoard(level);
      if (!board) {
        this.onError('invalid-board');
        return;
      }
      this.level = level;
      this.usedSeeds.push(level.seed);
      this.boards = this.members.map(() => board);
      this.phase = 'round';
      this.startTime = Date.now() + COUNTDOWN_MS;
      this.deadline = this.startTime + level.seconds * 1_000;
      this.publish();
      this.setTimer(() => this.finishRound(null), this.deadline);
    };
    if (!this.findLevel) {
      announce(fallback);
      return;
    }
    const search = new AbortController();
    this.roundSearch = search;
    const excludedSeeds = [...this.usedSeeds, ...this.rounds.filter((_, round) => round > this.round)];
    this.findLevel({ difficulty: this.difficulty, fallback, excludedSeeds, signal: search.signal })
      .catch(() => fallback)
      .then(level => {
        if (search.signal.aborted) return;
        this.roundSearch = null;
        announce(isBattleLevel(this.difficulty, level) && !excludedSeeds.includes(level.seed) ? level : fallback);
      });
  }

  get moveCount() {
    return (this.moves[this.player] ?? 0) + this.pending.length;
  }

  canSlide() {
    const now = Date.now();
    return !this.stopped && !this.disconnected && this.phase === 'round' && this.board && !hasEscaped(this.board)
      && now >= this.startTime && now < this.deadline;
  }

  slide(id, axis, distance) {
    if (!this.canSlide()) return false;
    const next = moveBlock(this.board, id, axis, distance);
    if (!next) return false;
    if (this.host) this.recordMove(0, next);
    else {
      const move = { type: 'move', series: this.series, round: this.round, n: this.moveCount + 1, id, axis, distance };
      this.pending.push(move);
      this.boards[this.player] = next;
      this.wire.send(move);
      this.onChange();
    }
    return true;
  }

  recordMove(player, board) {
    this.boards[player] = board;
    this.moves[player] += 1;
    if (hasEscaped(board)) this.finishRound(player);
    else this.publish();
  }

  finishRound(winner) {
    if (this.phase !== 'round' || this.stopped) return;
    clearTimeout(this.timer);
    const points = winner == null ? 0 : scoreRun(this.level.par, this.moves[winner]);
    this.results.push({ winner, points, moves: [...this.moves] });
    this.phase = this.results.length === ROUND_COUNT ? 'complete' : 'result';
    this.nextRoundTime = Date.now() + BREAK_MS;
    this.publish();
    if (this.phase === 'result') this.setTimer(() => this.nextRound(), this.nextRoundTime);
  }

  requestRematch() {
    if (this.phase !== 'complete' || this.disconnected || this.votes[this.player] || this.connectedCount < 2) return;
    if (this.host) this.vote(0);
    else this.wire.send({ type: 'rematch', series: this.series });
  }

  vote(player) {
    if (this.phase !== 'complete' || this.connectedCount < 2) return;
    this.votes[player] = true;
    this.publish();
  }

  receiveAsHost(member, message) {
    const player = this.members.indexOf(member);
    const wire = this.channels.get(member.token);
    if (message.type === 'leave') {
      this.channels.delete(member.token);
      wire.close();
      if (this.phase === 'lobby') {
        this.members.splice(player, 1);
        this.moves.splice(player, 1);
        this.votes.splice(player, 1);
      } else {
        member.left = true;
        this.votes[player] = false;
      }
      this.publish();
    } else if (message.type === 'profile') {
      Object.assign(member, normalizeBattleProfile(message.profile));
      this.publish();
    } else if (message.type === 'rematch' && message.series === this.series && !this.votes[player]) {
      this.vote(player);
    } else if (message.type === 'move' && this.phase === 'round' && message.series === this.series && message.round === this.round) {
      const now = Date.now();
      if (now >= this.deadline) this.finishRound(null);
      else {
        const next = now >= this.startTime && message.n === this.moves[player] + 1
          && moveBlock(this.boards[player], message.id, message.axis, message.distance);
        if (next) this.recordMove(player, next);
        else this.sendState(player, wire, this.state(), message.n);
      }
    }
  }
}
