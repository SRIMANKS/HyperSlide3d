import { CELL_COUNT, CELL_POSITIONS, STRIDES, cellIndex, exitPosition, fixedCells, positionInBounds } from '../grid.js';
import { cellsIn, volume } from '../generation-tools.js';
import { availableSlides, shift, TARGET_ID } from '../rules.js';

export const PREFLIGHT_REASONS = {
  fixed: 'Every interior cell must be empty or occupied by a movable block.',
  shape: 'The layout needs 5–15 movable blocks with valid, non-overlapping footprints.',
  fill: 'The layout is too sparse or has too little room to slide.',
  alignment: 'The target cube starts on the exit line.',
  'open-route': 'The target cube can escape without moving any other block.',
  mobility: 'Fewer than two blocks can move at the start.',
  branching: 'Too many move directions are available at the start.',
  packing: 'The seed could not pack enough blocks with these settings.',
  'state-limit': 'The packed layout had too many reachable positions to map.',
  'no-deep-start': 'No suitable starting position was found for this packing.',
};

export function moveDirections(moves) {
  return new Set(moves.map(({ id, axis, distance }) => `${id}/${axis}/${Math.sign(distance)}`));
}

function hasOpenRoute(target, exit, occupied) {
  const start = cellIndex(target.position);
  const goal = cellIndex(exitPosition(exit));
  const queue = [start];
  const seen = new Set(queue);
  for (const current of queue) {
    if (current === goal) return true;
    for (const [axis, stride] of STRIDES.entries()) {
      for (const direction of [-1, 1]) {
        const next = current + direction * stride;
        if (!positionInBounds(shift(CELL_POSITIONS[current], axis, direction))
          || occupied.has(next) || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

export function preflightSlices(board, constraints = {}) {
  if (fixedCells(board).length) return { passed: false, issues: ['fixed'], openingBranches: 0 };
  const issues = [];
  const occupied = new Set();
  const ids = new Set();
  const target = board.pieces.find(piece => piece.id === TARGET_ID);
  let invalid = !target || board.pieces.length < 6 || board.pieces.length > 16;
  for (const piece of board.pieces) {
    const count = volume(piece.size);
    if (ids.has(piece.id) || !positionInBounds(piece.position)
      || !piece.size.every(value => Number.isInteger(value) && value >= 1 && value <= 4)
      || (piece === target ? count !== 1 : count < (constraints.minCells ?? 1) || count > (constraints.maxCells ?? 16))) {
      invalid = true;
      break;
    }
    ids.add(piece.id);
    for (const cell of cellsIn(piece)) {
      if (!positionInBounds(cell) || occupied.has(cellIndex(cell))) invalid = true;
      else occupied.add(cellIndex(cell));
    }
  }
  const exit = exitPosition(board.exit);
  if (!positionInBounds(exit) || ![0, 1, 2].includes(board.exit.axis)
    || ![-1, 1].includes(board.exit.direction)
    || exit[board.exit.axis] !== (board.exit.direction > 0 ? 3 : 0)) invalid = true;
  if (invalid) return { passed: false, issues: ['shape'], openingBranches: 0 };

  const fill = occupied.size / CELL_COUNT;
  if (fill < 0.55 || fill > 0.88) issues.push('fill');
  if (target.position.every((coordinate, axis) => axis === board.exit.axis || coordinate === exit[axis])) {
    issues.push('alignment');
  }
  if (hasOpenRoute(target, board.exit, occupied)) issues.push('open-route');

  const moves = availableSlides(board, { allowExit: false });
  const openingBranches = moveDirections(moves).size;
  if (new Set(moves.map(move => move.id)).size < 2) issues.push('mobility');
  if (openingBranches > 32) issues.push('branching');
  return { passed: issues.length === 0, issues, openingBranches };
}
