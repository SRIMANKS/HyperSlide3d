import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateLayout } from '../src/puzzle/generator.js';
import { cellIndex, CELL_POSITIONS } from '../src/puzzle/grid.js';
import { availableSlides, hasEscaped, moveBlock, TARGET_ID } from '../src/puzzle/rules.js';
import { solvePuzzle } from '../src/puzzle/solver/index.js';
import { compilePuzzle, packPositions } from '../src/puzzle/solver/model.js';

function block(id, position, size = [1, 1, 1]) {
  return { id, position, size };
}

function exit(cell = [3, 0, 0], axis = 0, direction = 1) {
  return { cell, axis, direction };
}

test('state map counts real layers and marks where the shortest route meets', () => {
  const board = { pieces: [block(TARGET_ID, [0, 0, 0])], exit: exit([3, 1, 0]) };
  const result = solvePuzzle(board, { collectTrace: true });
  const { fromStart, fromExit, meeting } = result.search;
  const layers = [...fromStart.filter(Boolean), ...fromExit.filter(Boolean)];
  assert.equal(fromStart[0].found, 1);
  assert.equal(fromExit[1].found, 4);
  assert.equal(meeting.fromStart + meeting.fromExit, result.moveCount);
  assert.equal(layers.reduce((sum, layer) => sum + layer.expanded, 0), result.nodesExpanded);
  assert.ok(layers.every(layer => layer.expanded + layer.pruned <= layer.found));
  const limited = solvePuzzle(board, { collectTrace: true, maxNodes: 0 });
  assert.equal(limited.status, 'budget');
  assert.equal(limited.nodesExpanded, 0);
  assert.equal(limited.search.meeting, null);
});

function replay(board, result) {
  for (const { id, axis, distance, from, to } of result.path) {
    assert.equal(cellIndex(board.pieces.find(piece => piece.id === id).position), from);
    board = moveBlock(board, id, axis, distance);
    assert.ok(board);
    if (to !== 64) assert.equal(cellIndex(board.pieces.find(piece => piece.id === id).position), to);
  }
  assert.ok(hasEscaped(board));
}

// Independent one-sided BFS uses the game rules and retains concrete IDs.
function breadthFirstDistance(board) {
  const keyOf = state => state.pieces.map(piece => piece.position.join(',')).join(';');
  const queue = [{ board, depth: 0 }];
  const seen = new Set([keyOf(board)]);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const { board: state, depth } = queue[cursor];
    if (hasEscaped(state)) return depth;
    for (const { id, axis, distance } of availableSlides(state)) {
      const next = moveBlock(state, id, axis, distance);
      const key = keyOf(next);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ board: next, depth: depth + 1 });
    }
  }
  return null;
}

test('uses the x + 4y + 16z grid and counts a full exit slide as one move', () => {
  assert.equal(cellIndex([1, 2, 3]), 57);
  const board = { pieces: [block(TARGET_ID, [0, 0, 0])], exit: { ...exit(), cell: 3 } };
  const result = solvePuzzle(board);
  assert.equal(result.status, 'solved');
  assert.equal(result.nodesExpanded, 0);
  assert.deepEqual(result.path, [{ id: TARGET_ID, axis: 0, distance: 4, from: 0, to: 64 }]);
  replay(board, result);
  assert.equal(solvePuzzle(moveBlock(board, TARGET_ID, 0, 4)).moveCount, 0);
});

test('uses identical ordered shape dimensions as the canonical group, independent of labels', () => {
  const board = { pieces: [
    block(TARGET_ID, [0, 0, 1]), block('a', [1, 0, 1]), block('b', [2, 0, 1]),
    block('wide', [1, 2, 0], [2, 1, 1]), block('tall', [2, 2, 2], [1, 2, 1]),
  ], exit: exit() };
  const relabeled = { ...board, pieces: [...board.pieces].reverse().map(piece => ({
    ...piece, id: { a: 'b', b: 'a' }[piece.id] ?? piece.id,
  })) };
  const first = compilePuzzle(board);
  const second = compilePuzzle(relabeled);
  assert.equal(first.groups.length, 4);
  assert.equal(packPositions(first.positions), packPositions(second.positions));
  const result = solvePuzzle(relabeled);
  assert.equal(result.moveCount, 2);
  replay(relabeled, result);
});

test('walls, voids, and permanent freezes block movement without pruning a movable blocker', () => {
  const corridor = CELL_POSITIONS.filter(([x, y, z]) => !(z === 0 && (y === 0 || (x === 1 && y === 1))));
  const pieces = [block(TARGET_ID, [0, 0, 0]), block('gate', [1, 0, 0])];
  const board = {
    pieces,
    walls: corridor.slice(0, 30).map(cellIndex),
    voids: corridor.slice(30).map(cellIndex),
    exit: exit(),
  };
  assert.equal(moveBlock(board, TARGET_ID, 0, 2), null);
  const result = solvePuzzle(board);
  assert.equal(result.moveCount, 2);
  assert.equal(result.path[0].id, 'gate');
  replay(board, result);
  const sealed = { ...board, walls: [...board.walls, cellIndex([1, 1, 0])], pieces: [
    block(TARGET_ID, [0, 0, 0]), block('gate', [1, 0, 0], [3, 1, 1]),
  ] };
  const dead = solvePuzzle(sealed);
  assert.equal(dead.status, 'unsolvable');
  assert.equal(dead.nodesExpanded, 0);
  assert.equal(dead.moveCount, null);
});

test('exceeding a configurable time or state budget is inconclusive', () => {
  const { board } = generateLayout('BLOX-02');
  const capped = solvePuzzle(board, { maxNodes: 1 });
  assert.equal(capped.status, 'budget');
  assert.equal(capped.budgetReason, 'nodes');
  assert.equal(capped.nodesExpanded, 1);
  assert.equal(capped.solvable, false);
  assert.equal(capped.moveCount, null);
  assert.deepEqual(capped.path, []);
  assert.equal(solvePuzzle(board, { maxMs: 0 }).budgetReason, 'time');
  assert.throws(() => solvePuzzle({ ...board, walls: [cellIndex(board.exit.cell)] }), /occupies the exit/);
});

test('returns a shortest, playable route for the starter seed', () => {
  const { board } = generateLayout('BLOX-02');
  const result = solvePuzzle(board, { maxMs: 8_000 });
  assert.equal(result.moveCount, 8);
  replay(board, result);
});

test('symbolic reverse search agrees with concrete BFS across orientations and fixed layouts', () => {
  for (const axis of [0, 1, 2]) {
    for (const direction of [-1, 1]) {
      const cell = [1, 1, 1];
      cell[axis] = direction === 1 ? 3 : 0;
      const position = [2, 2, 2];
      position[axis] = direction === 1 ? 0 : 3;
      const board = {
        pieces: [block(TARGET_ID, position), block('a', cell), block('b', [1, 1, 1])],
        walls: [0, 63],
        exit: exit(cell, axis, direction),
      };
      const result = solvePuzzle(board);
      assert.equal(result.moveCount, breadthFirstDistance(board));
      replay(board, result);
    }
  }
});
