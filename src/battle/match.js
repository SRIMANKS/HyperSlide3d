import { scoreRun } from '../levels/run-score.js';
import { previewPuzzle } from '../puzzle/index.js';
import { hasEscaped, moveBlock } from '../puzzle/rules.js';
import { DEEP_SLICE_VERSION } from '../puzzle/spec.js';
import { ROUND_COUNT, battleLevel, chooseRounds, isBattleLevel } from './catalog.js';

const COUNTDOWN_MS = 3_000;
const BREAK_MS = 5_000;
const RESPONSE_MS = 15_000;

export function matchTotals(results) {
  const wins = [0, 0];
  const scores = [0, 0];
  for (const { winner, points } of results) {
    if (winner == null) continue;
    wins[winner] += 1;
    scores[winner] += points;
  }
  const difference = wins[0] - wins[1] || scores[0] - scores[1];
  return { wins, scores, winner: difference === 0 ? null : Number(difference < 0) };
}

function validCounts(value) {
  return Array.isArray(value) && value.length === 2
    && value.every(count => Number.isSafeInteger(count) && count >= 0);
}

export class BattleMatch {
  constructor(link, { difficulty, findLevel, onChange, onDisconnect }) {
    this.link = link;
    this.host = link.host;
    this.player = this.host ? 0 : 1;
    this.difficulty = difficulty;
    this.findLevel = findLevel;
    this.onChange = onChange;
    this.onDisconnect = onDisconnect;
    this.round = -1;
    this.series = 0;
    this.phase = 'connecting';
    this.results = [];
    this.moves = [0, 0];
    this.rematchVotes = [false, false];
    this.usedSeeds = [];
    this.previousSeeds = [];
    this.oneWayMs = 0;
    this.finishedMove = false;
    this.disconnected = false;
  }

  start() {
    this.watchPeer();
    this.link.listen(message => this.receive(message), () => this.interrupt('Your opponent disconnected.'));
    if (!this.host) this.link.send({ type: 'hello' });
  }

  setTimer(fn, delay) {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, Math.max(0, delay));
  }

  watchPeer() {
    this.setTimer(() => this.interrupt('Your opponent stopped responding.'), RESPONSE_MS);
  }

  stop() {
    clearTimeout(this.timer);
    this.roundSearch?.abort();
    this.link.close();
  }

  interrupt(message) {
    if (this.disconnected) return;
    this.disconnected = true;
    this.disconnectMessage = message;
    this.stop();
    this.onDisconnect(message);
  }

  prepare(round, level) {
    const layout = previewPuzzle(level);
    if (!layout.preflight?.passed || (level.version === DEEP_SLICE_VERSION && layout.depth !== level.par)) {
      this.interrupt('The two boards could not be verified. Start a new match.');
      return false;
    }
    this.round = round;
    this.level = level;
    this.board = layout.board;
    this.usedSeeds.push(level.seed);
    this.opponentBoard = this.host ? this.board : null;
    this.moves = [0, 0];
    this.finishedMove = false;
    this.phase = 'preparing';
    this.onChange();
    return true;
  }

  nextRound() {
    const round = this.round + 1;
    const fallback = battleLevel(this.difficulty, this.rounds[round]);
    const announce = level => {
      if (!this.prepare(round, level)) return;
      this.watchPeer();
      this.link.send({ type: 'prepare', round, difficulty: this.difficulty, level: { seed: level.seed, par: level.par } });
    };
    if (!this.findLevel) {
      announce(fallback);
      return;
    }
    this.phase = 'finding';
    this.onChange();
    this.link.send({ type: 'finding', round });
    const search = new AbortController();
    this.roundSearch = search;
    const excludedSeeds = [...this.previousSeeds, ...this.usedSeeds];
    this.findLevel({ difficulty: this.difficulty, fallback, excludedSeeds, signal: search.signal })
      .catch(() => fallback)
      .then(level => {
        if (search.signal.aborted) return;
        this.roundSearch = null;
        announce(isBattleLevel(this.difficulty, level) && !excludedSeeds.includes(level.seed) ? level : fallback);
      });
  }

  requestRematch() {
    if (this.phase !== 'complete' || this.disconnected || this.rematchVotes[this.player]) return;
    if (this.host) this.registerRematch(0);
    else {
      this.rematchVotes[1] = true;
      this.link.send({ type: 'rematch' });
      this.onChange();
    }
  }

  registerRematch(player) {
    if (this.rematchVotes[player]) return;
    this.rematchVotes[player] = true;
    this.link.send({ type: 'rematch-state', ready: [...this.rematchVotes] });
    if (this.rematchVotes.every(Boolean)) {
      this.rounds = chooseRounds(this.difficulty, this.rounds);
      this.resetForRematch();
      this.nextRound();
    } else this.onChange();
  }

  resetForRematch() {
    this.series += 1;
    this.round = -1;
    this.results = [];
    this.moves = [0, 0];
    this.finishedMove = false;
    this.previousSeeds = this.usedSeeds;
    this.usedSeeds = [];
    this.rematchVotes = [false, false];
  }

  startRound(delay) {
    this.phase = 'round';
    this.startTime = performance.now() + delay;
    this.deadline = this.startTime + this.level.seconds * 1_000;
    if (this.host) this.setTimer(() => this.finishRound(null), this.deadline - performance.now());
    else this.setTimer(() => this.interrupt('The round result did not arrive.'), this.deadline - performance.now() + RESPONSE_MS);
    this.onChange();
  }

  canSlide() {
    const now = performance.now();
    return !this.disconnected && !this.finishedMove && this.phase === 'round'
      && now >= this.startTime && now < this.deadline;
  }

  slide(id, axis, distance) {
    if (!this.canSlide()) return false;
    const next = moveBlock(this.board, id, axis, distance);
    if (!next) return false;
    this.board = next;
    this.moves[this.player] += 1;
    this.finishedMove = hasEscaped(next);
    if (this.host) this.publishMove(this.player, this.finishedMove);
    else {
      this.link.send({ type: 'move', round: this.round, n: this.moves[this.player], id, axis, distance });
      this.onChange();
    }
    return true;
  }

  publishMove(player, escaped) {
    if (escaped) this.finishRound(player);
    else {
      this.link.send({ type: 'progress', round: this.round, moves: this.moves });
      this.onChange();
    }
  }

  finishRound(winner) {
    const points = winner == null ? 0 : scoreRun(this.level.par, this.moves[winner]);
    const result = { winner, points, moves: [...this.moves] };
    this.link.send({ type: 'result', round: this.round, ...result });
    this.applyResult(result);
    if (this.phase !== 'complete') this.setTimer(() => this.nextRound(), this.nextRoundTime - performance.now());
  }

  applyResult({ winner, points, moves }) {
    clearTimeout(this.timer);
    this.moves = [...moves];
    this.results.push({ winner, points, moves: [...moves] });
    this.phase = this.results.length === ROUND_COUNT ? 'complete' : 'result';
    this.nextRoundTime = this.phase === 'result' ? performance.now() + Math.max(0, BREAK_MS - this.oneWayMs) : null;
    this.onChange();
  }

  receive(message) {
    if (!message || typeof message !== 'object' || this.disconnected) return;
    if (this.host) this.receiveAsHost(message);
    else this.receiveAsGuest(message);
  }

  receiveAsHost(message) {
    if (message.type === 'rematch' && this.phase === 'complete') {
      this.registerRematch(1);
      return;
    }
    if (message.type === 'hello' && this.phase === 'connecting') {
      this.rounds = chooseRounds(this.difficulty);
      this.nextRound();
      return;
    }
    if (message.round !== this.round) return;
    if (message.type === 'ready' && this.phase === 'preparing') {
      this.startRound(COUNTDOWN_MS);
      this.link.send({ type: 'start', round: this.round });
    } else if (message.type === 'move' && this.phase === 'round') {
      const now = performance.now();
      if (now >= this.deadline) this.finishRound(null);
      else if (now >= this.startTime && message.n === this.moves[1] + 1) {
        const next = moveBlock(this.opponentBoard, message.id, message.axis, message.distance);
        if (!next) return;
        this.opponentBoard = next;
        this.moves[1] += 1;
        this.publishMove(1, hasEscaped(next));
      }
    }
  }

  receiveAsGuest(message) {
    if (message.type === 'rematch-state' && this.phase === 'complete') {
      const { ready } = message;
      if (Array.isArray(ready) && ready.length === 2 && ready.every(vote => typeof vote === 'boolean')) {
        this.rematchVotes = [ready[0], ready[1] || this.rematchVotes[1]];
        this.onChange();
      }
      return;
    }
    if (message.type === 'finding') {
      const rematch = this.phase === 'complete' && this.rematchVotes.every(Boolean);
      if ((rematch && message.round === 0)
        || (['connecting', 'result'].includes(this.phase) && message.round === this.round + 1)) {
        this.phase = 'finding';
        this.watchPeer();
        this.onChange();
      }
      return;
    }
    if (message.type === 'prepare') {
      const rematch = (this.phase === 'complete' || this.phase === 'finding') && this.rematchVotes.every(Boolean);
      const nextRound = rematch ? 0 : this.round + 1;
      const { difficulty, level } = message;
      if ((!rematch && !['connecting', 'finding', 'result'].includes(this.phase)) || message.round !== nextRound
        || message.round >= ROUND_COUNT || !isBattleLevel(difficulty, level)
        || (this.difficulty && this.difficulty !== message.difficulty)
        || this.usedSeeds.includes(level.seed) || (!rematch && this.previousSeeds.includes(level.seed))) return;
      if (rematch) this.resetForRematch();
      this.difficulty = difficulty;
      if (!this.prepare(message.round, battleLevel(difficulty, level.seed, level.par))) return;
      this.readyTime = performance.now();
      this.watchPeer();
      this.link.send({ type: 'ready', round: this.round });
      return;
    }
    if (message.round !== this.round) return;
    if (message.type === 'start' && this.phase === 'preparing') {
      this.oneWayMs = (performance.now() - this.readyTime) / 2;
      this.startRound(Math.max(500, COUNTDOWN_MS - this.oneWayMs));
      return;
    }
    if (this.phase !== 'round' || !validCounts(message.moves)) return;
    if (message.type === 'progress') {
      this.moves[0] = message.moves[0];
      this.onChange();
    } else if (message.type === 'result' && [null, 0, 1].includes(message.winner)) {
      const points = message.winner == null ? 0 : scoreRun(this.level.par, message.moves[message.winner]);
      if (points == null || points !== message.points) return;
      this.applyResult({ ...message, points });
      if (this.phase !== 'complete') this.watchPeer();
    }
  }
}
