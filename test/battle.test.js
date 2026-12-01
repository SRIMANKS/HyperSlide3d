import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIFFICULTIES, ROUND_COUNT, battleLevel } from '../src/battle/catalog.js';
import { BattleMatch, matchTotals } from '../src/battle/match.js';
import { newRoomCode, normalizeRoomCode } from '../src/battle/room-code.js';
import { searchBattleRound } from '../src/battle/round-search.js';
import { buildPuzzle } from '../src/puzzle/index.js';
import { availableSlides } from '../src/puzzle/rules.js';
import { solvePuzzle } from '../src/puzzle/solver/index.js';

function pairedMatch({ difficulty = 'easy', findLevel } = {}) {
  const inbox = [];
  const close = () => {};
  const endpoints = [true, false].map((host, index) => ({
    host, close,
    listen(receive) { this.receive = receive; },
    send(message) { inbox.push(() => endpoints[1 - index].receive(structuredClone(message))); },
  }));
  const [host, guest] = endpoints.map(endpoint => {
    const match = new BattleMatch(endpoint, {
      difficulty: endpoint.host ? difficulty : null,
      findLevel: endpoint.host ? findLevel : undefined,
      onChange() {},
      onDisconnect(message) { assert.fail(message); },
    });
    match.setTimer = callback => { match.advance = callback; };
    return match;
  });
  const deliver = () => {
    while (inbox.length) inbox.shift()();
  };
  host.start();
  guest.start();
  deliver();
  return { host, guest, deliver };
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
    host.startTime = guest.startTime = performance.now() - 5;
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
  assert.deepEqual(host.rematchVotes, [false, true]);
  host.requestRematch();
  deliver();
  for (const match of [host, guest]) {
    assert.equal(match.series, 1);
    assert.equal(match.round, 0);
    assert.equal(match.phase, 'round');
    assert.deepEqual(match.results, []);
    assert.deepEqual(match.rematchVotes, [false, false]);
    assert.equal(match.usedSeeds.length, 1);
    assert.ok(!previousRounds.includes(match.usedSeeds[0]));
  }
  assert.deepEqual(guest.board, host.board);
});

test('a timed out round draws with zero points and duplicate or early slides do not count', () => {
  const { host, guest, deliver } = pairedMatch();
  const [move] = availableSlides(guest.board);
  const message = { type: 'move', round: 0, n: 1, ...move };
  guest.link.send(message);
  deliver();
  assert.equal(host.moves[1], 0);

  host.startTime = guest.startTime = performance.now() - 5;
  guest.link.send({ ...message, round: 1 });
  guest.link.send({ ...message, id: 'unknown' });
  guest.link.send(message);
  guest.link.send(message);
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
  const seeds = [used[0], DIFFICULTIES.hard.levels[0][0], candidate[0]];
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
