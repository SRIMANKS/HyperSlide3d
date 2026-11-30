import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIZE, STARTER_SEED, TARGET_ID, generatePuzzle, hasEscaped, moveBlock, slideLimit } from '../src/puzzle.js';

test('a seed reproduces its starting layout', () => {
  assert.deepEqual(generatePuzzle('  BLOX-01  '), generatePuzzle(STARTER_SEED));
  assert.notDeepEqual(generatePuzzle('another-seed').pieces, generatePuzzle(STARTER_SEED).pieces);
});

test('sliding checks every traversed cell and only the red cube fits through the marked exit', () => {
  const board = {
    exit: { cell: [1, 1, 3], axis: 2, direction: 1 },
    pieces: [
      { id: TARGET_ID, position: [1, 1, 0], size: [1, 1, 1] },
      { id: 'blocker', position: [1, 1, 2], size: [1, 1, 1] },
    ],
  };
  assert.equal(slideLimit(board, TARGET_ID, 2, 1), 1);
  assert.equal(moveBlock(board, TARGET_ID, 2, 3), null);
  assert.equal(moveBlock(board, 'blocker', 2, 2), null);
  assert.equal(moveBlock(board, TARGET_ID, 0, -2), null);
  assert.equal(moveBlock(board, TARGET_ID, 2, 0.5), null);
  assert.equal(moveBlock(board, TARGET_ID, 2, 0), null);

  const cleared = moveBlock(board, 'blocker', 0, 1);
  const atExit = moveBlock(cleared, TARGET_ID, 2, 3);
  assert.equal(hasEscaped(atExit), false);
  const escaped = moveBlock(atExit, TARGET_ID, 2, 1);
  assert.equal(hasEscaped(escaped), true);
  assert.equal(moveBlock(escaped, 'blocker', 0, -1), null);
  assert.deepEqual(board.pieces[0].position, [1, 1, 0]);
});

test('generated puzzles have no overlapping blocks and admit an escape on all six faces', () => {
  const faces = new Set();
  for (let index = 0; index < 256; index += 1) {
    const board = generatePuzzle(`seed-${index}`);
    faces.add(board.exit.face);
    const occupied = new Set();
    for (const { position: [x, y, z], size: [width, height, depth] } of board.pieces) {
      for (let i = x; i < x + width; i += 1) {
        for (let j = y; j < y + height; j += 1) {
          for (let k = z; k < z + depth; k += 1) {
            const cell = [i, j, k];
            assert.ok(cell.every(value => value >= 0 && value < SIZE));
            assert.ok(!occupied.has(cell.join(',')), `Overlap in ${board.seed} at ${cell}`);
            occupied.add(cell.join(','));
          }
        }
      }
    }

    const [gateAxis, latchAxis] = board.basis;
    const { axis, direction } = board.exit;
    const target = board.pieces.find(piece => piece.id === TARGET_ID);
    const distanceToExit = (board.exit.cell[axis] - target.position[axis]) * direction + 1;
    assert.equal(moveBlock(board, TARGET_ID, axis, direction * distanceToExit), null);

    const lowered = moveBlock(board, 'latch', Math.abs(latchAxis) - 1, -Math.sign(latchAxis));
    assert.ok(lowered, `Latch blocked in ${board.seed}`);
    const cleared = moveBlock(lowered, 'gate', Math.abs(gateAxis) - 1, -Math.sign(gateAxis));
    assert.ok(cleared, `Gate blocked in ${board.seed}`);
    const distance = slideLimit(cleared, TARGET_ID, axis, direction) * direction;
    const escaped = moveBlock(cleared, TARGET_ID, axis, distance);
    assert.ok(escaped && hasEscaped(escaped), `Exit blocked in ${board.seed}`);
  }
  assert.equal(faces.size, 6);
});
