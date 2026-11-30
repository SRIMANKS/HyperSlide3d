import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellsIn, volume } from '../src/puzzle/generation-tools.js';
import { generateLayout } from '../src/puzzle/generator.js';
import { buildPuzzle } from '../src/puzzle/index.js';
import { hasEscaped, moveBlock, SIZE, TARGET_ID } from '../src/puzzle/rules.js';
import { DEFAULT_CONSTRAINTS, FACES, SLICE_VERSION, readSpec, writeSpec } from '../src/puzzle/spec.js';

test('lab and game URLs recreate the same board, including custom settings', () => {
  const spec = { version: 2, seed: 'chunky & tall', constraints: {
    minCells: 4, maxCells: 12, fill: 78, scramble: 46, shape: 'long', face: 'Top',
  } };
  const lab = new URL(writeSpec(spec, '/lab/'), 'https://blox.example');
  const game = new URL(writeSpec(spec), 'https://blox.example');
  assert.deepEqual(readSpec(lab.searchParams), spec);
  assert.deepEqual(readSpec(game.searchParams, { classicLinks: true }), spec);
  const { board } = generateLayout(spec.seed, spec.constraints);
  assert.deepEqual(buildPuzzle(readSpec(game.searchParams, { classicLinks: true })), board);
  assert.equal(board.exit.face, 'Top');
});

test('old seed URLs still load the classic layout', () => {
  const spec = readSpec(new URLSearchParams('seed=BLOX-01'), { classicLinks: true });
  assert.equal(spec.version, 1);
  const board = buildPuzzle(spec);
  assert.equal(board.exit.face, 'Front');
  assert.deepEqual(board.pieces.slice(0, 3).map(({ position }) => position), [[2, 3, 1], [1, 3, 3], [0, 3, 2]]);
  assert.equal(readSpec(new URLSearchParams(), { classicLinks: true }).version, SLICE_VERSION);
  assert.equal(readSpec(new URLSearchParams('seed=BLOX-01&v=2'), { classicLinks: true }).version, 2);
});

test('size limits hold and the reversed scramble solves the layout for every exit face', () => {
  const constraints = [
    { minCells: 1, maxCells: 1, fill: 52, scramble: 12, shape: 'mixed' },
    { minCells: 8, maxCells: 16, fill: 80, scramble: 36, shape: 'compact' },
    { minCells: 3, maxCells: 6, fill: 70, scramble: 24, shape: 'long' },
  ];
  for (const face of FACES) {
    for (const settings of constraints) {
      const { board, reverseMoves, stats } = generateLayout(`test-${face}`, { ...settings, face });
      const occupied = new Set();
      assert.equal(board.exit.face, face);
      for (const piece of board.pieces) {
        const count = volume(piece.size);
        if (piece.id === TARGET_ID) assert.equal(count, 1);
        else assert.ok(count >= settings.minCells && count <= settings.maxCells);
        for (const cell of cellsIn(piece)) {
          assert.ok(cell.every(coordinate => coordinate >= 0 && coordinate < SIZE));
          assert.ok(!occupied.has(cell.join(',')));
          occupied.add(cell.join(','));
        }
      }
      assert.equal(stats.occupiedCells, occupied.size);
      assert.ok(stats.occupiedCells <= Math.round(settings.fill / 100 * SIZE ** 3));
      assert.equal(stats.scrambleSlides, reverseMoves.length);
      assert.ok(stats.scrambleSlides <= settings.scramble);

      let state = board;
      for (const move of reverseMoves) {
        state = moveBlock(state, move.id, move.axis, move.distance);
        assert.ok(state);
        assert.equal(hasEscaped(state), false);
      }
      const exited = moveBlock(state, TARGET_ID, board.exit.axis, board.exit.direction);
      assert.ok(exited && hasEscaped(exited));
    }
  }
});

test('the new starter and sampled defaults require more than the old three-move route', () => {
  for (const seed of ['BLOX-02', ...Array.from({ length: 32 }, (_, index) => `BLOX-${index}`)]) {
    const first = generateLayout(seed, DEFAULT_CONSTRAINTS);
    assert.ok(first.stats.minMoves >= 4, seed);
    assert.deepEqual(first, generateLayout(seed, DEFAULT_CONSTRAINTS));
  }
});
