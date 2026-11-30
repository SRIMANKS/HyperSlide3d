import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateChamberLayout } from '../src/puzzle/chambers/generator.js';
import { measureSolution, validateLevel } from '../src/puzzle/chambers/validation.js';
import { cellsIn } from '../src/puzzle/generation-tools.js';
import { CELL_POSITIONS, SIZE, cellIndex, fixedCells } from '../src/puzzle/grid.js';
import { buildPuzzle } from '../src/puzzle/index.js';
import { hasEscaped, moveBlock, TARGET_ID } from '../src/puzzle/rules.js';
import { FACES, SLICE_VERSION, readSpec, writeSpec } from '../src/puzzle/spec.js';

function replay(board, moves) {
  let state = board;
  for (const { id, axis, distance } of moves) {
    state = moveBlock(state, id, axis, distance);
    assert.ok(state, `${id}, ${axis}, ${distance}`);
  }
  assert.ok(hasEscaped(state));
}

test('old chamber and slice links open the current layout with empty interior spaces', () => {
  for (const version of [3, 4]) {
    const spec = readSpec(new URLSearchParams(`seed=room-test&v=${version}&zones=3&face=Top&minCells=3&fill=75`));
    assert.equal(spec.version, SLICE_VERSION);
    const lab = new URL(writeSpec(spec, '/lab/'), 'https://blox.example');
    const game = new URL(writeSpec(spec), 'https://blox.example');
    assert.deepEqual(readSpec(lab.searchParams), spec);
    const board = buildPuzzle(readSpec(game.searchParams, { classicLinks: true }));
    assert.deepEqual(fixedCells(board), []);
    assert.equal(board.exit.face, 'Top');
  }
});

test('both chamber counts and portal widths stay valid for all six faces', () => {
  const widths = new Set();
  for (const face of FACES) {
    for (const zones of [2, 3]) {
      const { board, stats, witness } = generateChamberLayout(`${face}-${zones}`, { face, zones });
      const walls = new Set(board.walls);
      const dividerCoordinate = board.exit.direction === 1 ? 2 : SIZE - 1 - 2;
      const divider = CELL_POSITIONS.filter(position => position[board.exit.axis] === dividerCoordinate);
      const doors = divider.filter(cell => !walls.has(cellIndex(cell)));
      assert.equal(doors.length, stats.doorwayWidth);
      assert.equal(stats.zones, zones);
      assert.ok(stats.blocks >= 5 && stats.blocks <= 8);
      const used = new Set(board.walls);
      for (const piece of board.pieces) {
        for (const position of cellsIn(piece)) {
          const cell = cellIndex(position);
          assert.ok(!used.has(cell));
          used.add(cell);
        }
      }
      widths.add(doors.length);
      replay(board, witness);
      const checked = validateLevel(board);
      assert.ok(checked.accepted, `${board.seed} rejected: ${checked.reason}`);
      replay(board, checked.solution.path);
    }
  }
  assert.deepEqual([...widths].sort(), [1, 2]);
});

test('the starter requires the key, helper, and gate in order', () => {
  const { board } = generateChamberLayout('BLOX-03');
  const checked = validateLevel(board);
  assert.equal(checked.tier, 'Hard');
  assert.equal(checked.solution.moveCount, 11);
  assert.equal(checked.metrics.blockingChainDepth, 3);
  const order = checked.solution.path.map(move => move.id);
  assert.ok(order.indexOf('key') < order.indexOf('helper'));
  assert.ok(order.indexOf('helper') < order.indexOf('gate'));
  assert.ok(order.indexOf('gate') < order.lastIndexOf(TARGET_ID));
});

test('metrics collapse continuation slides and validation separates trivial, fluff, and budget failures', () => {
  const simple = {
    pieces: [{ id: TARGET_ID, position: [0, 0, 0], size: [1, 1, 1] }],
    exit: { cell: [3, 0, 0], axis: 0, direction: 1 },
  };
  const metrics = measureSolution(simple, [
    { id: TARGET_ID, axis: 0, distance: 1 },
    { id: TARGET_ID, axis: 0, distance: 3 },
  ]);
  assert.equal(metrics.macroMoves, 1);
  assert.equal(metrics.glideRatio, 1);
  assert.equal(validateLevel(simple).reason, 'trivial');
  assert.equal(validateLevel(simple, { minMacroMoves: 1, minDistinctBlocks: 1 }).reason, 'empty-fluff');

  const { board } = generateChamberLayout('BLOX-03');
  const cutoff = validateLevel(board, { maxNodes: 1 });
  assert.equal(cutoff.reason, 'timeout');
  assert.equal(cutoff.solution.budgetReason, 'nodes');
});
