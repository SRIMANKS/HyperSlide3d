import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findOpeningMove } from '../src/puzzle/opening.js';
import { moveBlock, slideLimit } from '../src/puzzle/rules.js';

test('an opening hint moves a neighboring block to give a trapped target space', () => {
  const board = {
    exit: { cell: [3, 0, 0], axis: 0, direction: 1 },
    pieces: [
      { id: 'red', position: [0, 0, 0], size: [1, 1, 1] },
      { id: 'block-3', position: [1, 0, 0], size: [1, 1, 1] },
      { id: 'block-8', position: [0, 1, 0], size: [1, 1, 4] },
      { id: 'block-9', position: [0, 0, 1], size: [1, 1, 3] },
    ],
  };
  for (const axis of [0, 1, 2]) {
    for (const direction of [-1, 1]) assert.equal(slideLimit(board, 'red', axis, direction), 0);
  }
  const move = findOpeningMove(board, 'red');
  assert.deepEqual(move, { id: 'block-3', axis: 0, distance: 1 });
  const opened = moveBlock(board, move.id, move.axis, move.distance);
  assert.equal(slideLimit(opened, 'red', 0, 1), 1);
  assert.equal(findOpeningMove(opened, 'red'), null);
  assert.equal(findOpeningMove(board, 'missing-piece'), null);
});
