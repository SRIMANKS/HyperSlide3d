import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIFFICULTIES, ROUND_COUNT, battleLevel } from '../src/battle/catalog.js';
import { BattleMatch, matchTotals, ROOM_CAPACITY } from '../src/battle/match.js';
import { newRoomCode, normalizeRoomCode } from '../src/battle/room-code.js';
import { searchBattleRound } from '../src/battle/round-search.js';
import { normalPuzzle } from '../src/puzzle/difficulty.js';
import { searchQuickPuzzle } from '../src/puzzle/quick-search.js';
import { writeSpec, readSpec } from '../src/puzzle/spec.js';
import { buildPuzzle } from '../src/puzzle/index.js';
import { availableSlides } from '../src/puzzle/rules.js';
import { solvePuzzle } from '../src/puzzle/solver/index.js';

const token = seat => seat.toString(16).padStart(32, '0');

function battleRoom({ difficulty = 'easy', findLevel, mode = 'room' } = {}) {
  const inbox = [];
  let saved;
  const makeMatch = (seat, state) => {
    const match = new BattleMatch({
      host: seat === 0, mode, difficulty: seat === 0 ? difficulty : null, token: token(seat),
      guestToken: mode === 'quick' ? token(1) : undefined, profile: { username: `Name ${seat}`, avatar: 'fox' },
      findLevel, saved: state,
      onChange() {}, onSave(state) { saved = structuredClone(state); },
      onError(reason) { match.error = reason; },
    });
    match.setTimer = callback => { match.advance = callback; };
    return match;
  };
  const deliver = () => { while (inbox.length) inbox.shift()(); };
  let host = makeMatch(0);
  host.start();
  const join = (seat, guest = makeMatch(seat)) => {
    let online = true;
    let closed;
    const closure = new Promise(resolve => { closed = resolve; });
    const endpoints = [0, 1].map(index => ({
      closed: closure,
      close() { online = false; closed(); },
      listen(receive) { this.receive = receive; },
      send(message) {
        const copy = structuredClone(message);
        if (online) inbox.push(() => endpoints[1 - index].receive(copy));
      },
    }));
    host.attach(endpoints[0]);
    guest.attach(endpoints[1], () => {});
    deliver();
    return guest;
  };
  return {
    get host() { return host; },
    join, deliver,
    reloadHost() {
      host.stop();
      for (const wire of host.channels.values()) wire.close();
      host = makeMatch(0, saved);
      host.start();
      return host;
    },
  };
}

function pairedMatch(options) {
  const room = battleRoom(options);
  const guest = room.join(1);
  room.host.startMatch();
  room.deliver();
  return { ...room, guest };
}

test('room joins accept the displayed code and the full copied invite', () => {
  const code = newRoomCode();
  assert.equal(normalizeRoomCode(code), code);
  assert.equal(normalizeRoomCode(' j7km - 3nq9 '), 'J7KM3NQ9');
  assert.equal(normalizeRoomCode(`https://game.example/battle/?room=${code.toLowerCase()}#join`), code);
  assert.equal(normalizeRoomCode('https://game.example/battle/?seed=J7KM3NQ9'), '');
  assert.equal(normalizeRoomCode('J7KM3NQ90'), '');
});

test('both peers share four rounds and a 2–2 match uses the total points', () => {
  const { host, guest, deliver } = pairedMatch();
  for (let round = 0; round < ROUND_COUNT; round += 1) {
    assert.equal(host.round, round);
    assert.deepEqual(guest.board, host.board);
    const { path, moveCount } = solvePuzzle(host.board, { balanceFrontiers: true });
    assert.equal(moveCount, host.level.par);
    const first = path[0];
    assert.equal(guest.slide(first.id, first.axis, first.distance), false);
    host.startTime = guest.startTime = Date.now() - 5;
    const player = round % 2 ? guest : host;
    if (player === guest) {
      // A legal move and its reverse add two moves to the guest's solve.
      assert.ok(player.slide(first.id, first.axis, first.distance));
      deliver();
      assert.equal(host.moves[1], 1);
      assert.ok(player.slide(first.id, first.axis, -first.distance));
      deliver();
    }
    for (const { id, axis, distance } of path) {
      assert.ok(player.slide(id, axis, distance));
      deliver();
    }
    assert.deepEqual(guest.results, host.results);
    assert.equal(host.results[round].winner, player.player);
    if (round < ROUND_COUNT - 1) {
      host.advance();
      deliver();
    }
  }
  assert.equal(host.phase, 'complete');
  assert.equal(guest.phase, 'complete');
  const { wins, scores, winner } = matchTotals(host.results);
  assert.deepEqual(wins, [2, 2]);
  assert.equal(scores[0], 200);
  assert.ok(scores[1] < scores[0]);
  assert.equal(winner, 0);

  const previousRounds = [...host.usedSeeds];
  guest.requestRematch();
  deliver();
  assert.equal(host.phase, 'complete');
  assert.deepEqual(host.votes, [false, true]);
  host.requestRematch();
  deliver();
  for (const match of [host, guest]) {
    assert.equal(match.series, 1);
    assert.equal(match.round, 0);
    assert.equal(match.phase, 'round');
    assert.deepEqual(match.results, []);
    assert.deepEqual(match.votes, [false, false]);
    assert.ok(!previousRounds.includes(match.level.seed));
  }
  assert.deepEqual(guest.board, host.board);
});

test('a timed out round draws with zero points and duplicate or early slides do not count', () => {
  const { host, guest, deliver } = pairedMatch();
  const [move] = availableSlides(guest.board);
  const message = { type: 'move', series: 0, round: 0, n: 1, ...move };
  guest.wire.send(message);
  deliver();
  assert.equal(host.moves[1], 0);

  host.startTime = guest.startTime = Date.now() - 5;
  guest.wire.send({ ...message, round: 1 });
  guest.wire.send({ ...message, id: 'unknown' });
  guest.wire.send(message);
  guest.wire.send(message);
  deliver();
  assert.equal(host.moves[1], 1);

  host.advance();
  deliver();
  assert.deepEqual(host.results, [{ winner: null, points: 0, moves: [0, 1] }]);
  assert.deepEqual(guest.results, host.results);
  assert.equal(matchTotals(guest.results).winner, null);
});

test('every Battle puzzle reproduces its published par', () => {
  for (const [difficulty, { levels }] of Object.entries(DIFFICULTIES)) {
    for (const [id, par] of levels) {
      const board = buildPuzzle(battleLevel(difficulty, id));
      const solution = solvePuzzle(board, { maxMs: 8_000, maxNodes: 100_000, balanceFrontiers: true });
      assert.equal(solution.moveCount, par, board.seed);
    }
  }
});

test('a fresh Medium round skips used and out-of-range seeds before accepting a verified board', () => {
  const [used, candidate] = DIFFICULTIES.medium.levels;
  const seeds = [used[0], 'EASY-00I', candidate[0]];
  const result = searchBattleRound('medium', [used[0]], { maxMs: 8_000, seed: () => seeds.shift() });
  assert.equal(result.seed, candidate[0]);
  assert.equal(result.par, candidate[1]);
});

test('both players wait for the round picker and reconstruct the same Medium seed', async () => {
  const { host, guest, deliver } = pairedMatch({
    difficulty: 'medium',
    async findLevel({ fallback }) { return fallback; },
  });
  assert.equal(host.phase, 'finding');
  assert.equal(guest.phase, 'finding');
  await new Promise(setImmediate);
  deliver();
  assert.equal(host.phase, 'round');
  assert.equal(guest.phase, 'round');
  assert.equal(guest.level.seed, host.level.seed);
  assert.ok(host.level.par >= 20 && host.level.par <= 35);
  assert.deepEqual(guest.board, host.board);
});

test('private rooms admit up to eight players, start by choice, and score a win for any seat', () => {
  const room = battleRoom();
  const guests = Array.from({ length: ROOM_CAPACITY - 1 }, (_, index) => room.join(index + 1));
  assert.equal(room.host.phase, 'lobby');
  assert.equal(room.host.connectedCount, ROOM_CAPACITY);
  assert.deepEqual(guests.at(-1).players.map(player => player.username), room.host.players.map(player => player.username));
  assert.equal(room.join(ROOM_CAPACITY).error, 'room-full');
  room.host.startMatch();
  room.deliver();
  assert.equal(room.join(ROOM_CAPACITY + 1).error, 'match-started');
  const winner = guests.at(-1);
  assert.deepEqual(winner.board, room.host.board);
  room.host.startTime = winner.startTime = Date.now() - 5;
  const solution = solvePuzzle(winner.board, { maxMs: 8_000, maxNodes: 100_000, balanceFrontiers: true });
  assert.equal(solution.moveCount, winner.level.par);
  for (const { id, axis, distance } of solution.path) {
    assert.ok(winner.slide(id, axis, distance));
  }
  room.deliver();
  assert.equal(room.host.results[0].winner, ROOM_CAPACITY - 1);
  assert.equal(matchTotals(winner.results, ROOM_CAPACITY).winner, ROOM_CAPACITY - 1);
});

test('the same seat restores the authoritative board and deadline after both devices reload', async () => {
  const room = battleRoom();
  const guest = room.join(1);
  room.join(2);
  room.host.startMatch();
  room.deliver();
  const firstMove = availableSlides(guest.board)[0];
  room.host.startTime = guest.startTime = Date.now() - 5;
  assert.ok(guest.slide(firstMove.id, firstMove.axis, firstMove.distance));
  room.deliver();
  const originalBoard = guest.board;
  const { deadline, level } = room.host;
  const originalGuestSeat = guest.player;
  guest.wire.close();
  await Promise.resolve();
  room.deliver();
  assert.equal(guest.disconnected, true);
  assert.equal(guest.canSlide(), false);
  assert.equal(room.host.players[originalGuestSeat].connected, false);

  const host = room.reloadHost();
  const restored = room.join(1);
  assert.equal(host.deadline, deadline);
  assert.deepEqual(host.level, level);
  assert.equal(restored.player, originalGuestSeat);
  assert.equal(restored.moveCount, 1);
  assert.deepEqual(restored.board, originalBoard);
  assert.equal(restored.players.length, 3);
  assert.equal(restored.players[originalGuestSeat].avatar, 'fox');
  assert.equal(restored.disconnected, false);
});

test('quick match auto-starts with its assigned opponent and denies other tokens', () => {
  const room = battleRoom({ mode: 'quick' });
  assert.equal(room.join(2).error, 'room-full');
  const guest = room.join(1);
  assert.equal(room.host.phase, 'round');
  assert.deepEqual(guest.board, room.host.board);
  assert.equal(room.host.players.length, 2);
});

test('a multiplayer tiebreak ranks all players by wins and then by points', () => {
  assert.equal(matchTotals([{ winner: 2, points: 95 }, { winner: 1, points: 92 }], 3).winner, 2);
  assert.equal(matchTotals([{ winner: 2, points: 95 }, { winner: 1, points: 95 }], 3).winner, null);
});

test('quick play produces reproducible puzzles inside all three difficulty targets', () => {
  for (const [tier, { levels, depth }] of Object.entries(DIFFICULTIES)) {
    const [used, candidate] = levels;
    const seeds = [used[0], candidate[0]];
    const puzzle = searchQuickPuzzle(tier, { excludedSeeds: [used[0]], seed: () => seeds.shift() });
    assert.equal(puzzle.seed, candidate[0]);
    assert.ok(puzzle.depth >= depth.min && puzzle.depth <= depth.max);
    const url = new URL(writeSpec(puzzle), 'https://game.example');
    const restored = readSpec(url.searchParams, { classicLinks: true });
    assert.deepEqual(restored, normalPuzzle(tier, candidate[0]));
    assert.equal(solvePuzzle(buildPuzzle(restored), { maxMs: 8_000, balanceFrontiers: true }).moveCount, puzzle.depth);
  }
});
