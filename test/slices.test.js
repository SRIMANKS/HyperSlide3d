import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellsIn, seededRandom } from '../src/puzzle/generation-tools.js';
import { CELL_MASKS, cellIndex, positionInBounds, fixedCells } from '../src/puzzle/grid.js';
import { previewPuzzle } from '../src/puzzle/index.js';
import { hasEscaped, moveBlock } from '../src/puzzle/rules.js';
import { runSliceBatch } from '../src/puzzle/slices/batch.js';
import { generateSlicedLayout } from '../src/puzzle/slices/generator.js';
import { sliceVolume } from '../src/puzzle/slices/partition.js';
import { preflightSlices } from '../src/puzzle/slices/preflight.js';
import { evaluateSlice, rankLevels } from '../src/puzzle/slices/ranking.js';
import { DEFAULT_SLICE_CONSTRAINTS, readSpec, writeSpec } from '../src/puzzle/spec.js';

function replay(board, path) {
  let state = board;
  for (const { id, axis, distance } of path) {
    state = moveBlock(state, id, axis, distance);
    assert.ok(state);
  }
  return state;
}

test('guillotine slices respect the size limits and protected cells', () => {
  const reserved = CELL_MASKS[cellIndex([1, 1, 3])] | CELL_MASKS[cellIndex([1, 1, 2])];
  const result = sliceVolume(reserved, { minCells: 2, maxCells: 8, shape: 'long' }, seededRandom('cuts'));
  assert.ok(result.length > 3);
  let claimed = reserved;
  for (const slice of result) {
    assert.ok(slice.cells >= 2 && slice.cells <= 8);
    assert.equal(claimed & slice.mask, 0n);
    assert.ok(cellsIn(slice).every(positionInBounds));
    claimed |= slice.mask;
  }
});

test('a sliced seed shares its wall-free layout and reversible scramble between pages', () => {
  const spec = readSpec(new URLSearchParams('v=5&seed=CLEAR-11&face=Top'));
  assert.equal(spec.constraints.scramble, DEFAULT_SLICE_CONSTRAINTS.scramble);
  const layout = previewPuzzle(spec);
  const url = new URL(writeSpec(spec, '/levels/'), 'https://blox.example');
  assert.deepEqual(previewPuzzle(readSpec(url.searchParams)), layout);
  assert.equal(layout.board.exit.face, 'Top');
  assert.deepEqual(fixedCells(layout.board), []);
  assert.equal(layout.stats.totalCells, 64);
  const filled = new Set(layout.board.pieces.flatMap(piece => cellsIn(piece).map(cellIndex)));
  assert.equal(filled.size, layout.stats.occupiedCells);
  const atExit = replay(layout.board, layout.reverseMoves);
  const { axis, direction } = atExit.exit;
  assert.equal(hasEscaped(moveBlock(atExit, 'red', axis, direction)), true);
});

test('preflight skips sparse slices and reports the rule before searching', () => {
  const layout = generateSlicedLayout('sparse-2', { fill: 35 });
  assert.ok(layout.preflight.issues.includes('fill'));
  assert.equal(preflightSlices(layout.board).passed, false);
  assert.deepEqual(evaluateSlice(layout), {
    accepted: false, reason: 'preflight', issues: layout.preflight.issues, solution: null,
  });
});

test('verified depth and branching drive ranking, with shallow slices outside the range', () => {
  const deep = generateSlicedLayout('CLEAR-11');
  const result = evaluateSlice(deep);
  assert.equal(result.accepted, true);
  assert.deepEqual(preflightSlices({ ...deep.board, walls: [0] }).issues, ['fixed']);
  assert.equal(result.depth, 10);
  assert.ok(result.branching > 0);
  assert.equal(hasEscaped(replay(deep.board, result.solution.path)), true);
  assert.equal(evaluateSlice(deep, { maxNodes: 1 }).reason, 'timeout');
  assert.equal(evaluateSlice(generateSlicedLayout('CLEAR-3')).reason, 'depth');
  assert.deepEqual(rankLevels([
    { seed: 'd', score: 9, depth: 7, branching: 2 },
    { seed: 'a', score: 20, depth: 15, branching: 7 },
    { seed: 'c', score: 12, depth: 10, branching: 3 },
    { seed: 'b', score: 19, depth: 14, branching: 4 },
  ]).map(level => level.seed), ['a', 'b', 'c']);
});

test('the batch runs on time and ranks at most three verified levels', () => {
  const result = runSliceBatch({ durationMs: 70, maxSolveMs: 5, prefix: 'BATCH-TEST-' });
  assert.equal(result.complete, true);
  assert.ok(result.elapsedMs >= 70);
  assert.ok(result.generated > 0);
  assert.ok(result.top.length <= 3);
  assert.ok(result.solved <= result.attempted && result.attempted <= result.generated);
  assert.ok(result.top.every(level => level.depth >= 10 && level.depth <= 15));
});
