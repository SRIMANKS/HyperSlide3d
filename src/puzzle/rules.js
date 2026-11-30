import { CELL_POSITIONS, exitPosition, fixedCells, SIZE } from './grid.js';

export { SIZE } from './grid.js';
export const TARGET_ID = 'red';

const axes = [0, 1, 2];

export function sameCell(first, second) {
  return axes.every(axis => first[axis] === second[axis]);
}

export function shift(position, axis, distance) {
  return position.map((value, index) => index === axis ? value + distance : value);
}

export function coversCell(piece, cell) {
  return axes.every(axis => cell[axis] >= piece.position[axis]
    && cell[axis] < piece.position[axis] + piece.size[axis]);
}

export function hasEscaped({ pieces, exit }) {
  const target = pieces.find(piece => piece.id === TARGET_ID);
  return sameCell(target.position, shift(exitPosition(exit), exit.axis, exit.direction));
}

function validDirection(axis, direction) {
  return axes.includes(axis) && (direction === -1 || direction === 1);
}

function limitAlongAxis({ pieces, exit }, fixed, piece, axis, direction, allowExit) {
  const leading = direction > 0 ? piece.position[axis] + piece.size[axis] : piece.position[axis];
  let limit = direction > 0 ? SIZE - leading : leading;
  if (allowExit && piece.id === TARGET_ID && axis === exit.axis && direction === exit.direction
    && axes.every(other => other === axis || piece.position[other] === exitPosition(exit)[other])) {
    limit += 1;
  }

  for (const other of pieces) {
    if (other === piece) continue;
    const gap = direction > 0
      ? other.position[axis] - leading
      : leading - other.position[axis] - other.size[axis];
    if (gap < 0 || gap >= limit) continue;
    const obstructs = axes.every(dimension => dimension === axis
      || (other.position[dimension] < piece.position[dimension] + piece.size[dimension]
        && piece.position[dimension] < other.position[dimension] + other.size[dimension]));
    if (obstructs) limit = gap;
    if (limit === 0) break;
  }
  for (const cell of fixed) {
    const position = CELL_POSITIONS[cell];
    const gap = direction > 0 ? position[axis] - leading : leading - position[axis] - 1;
    if (gap < 0 || gap >= limit) continue;
    if (axes.every(dimension => dimension === axis
      || (position[dimension] >= piece.position[dimension]
        && position[dimension] < piece.position[dimension] + piece.size[dimension]))) limit = gap;
    if (limit === 0) break;
  }
  return limit;
}

export function slideLimit(board, id, axis, direction) {
  if (!validDirection(axis, direction) || hasEscaped(board)) return 0;
  const piece = board.pieces.find(item => item.id === id);
  return piece ? limitAlongAxis(board, fixedCells(board), piece, axis, direction, true) : 0;
}

export function availableSlides(board, { allowExit = true } = {}) {
  if (hasEscaped(board)) return [];
  const moves = [];
  const fixed = fixedCells(board);
  for (const piece of board.pieces) {
    for (const axis of axes) {
      for (const direction of [-1, 1]) {
        const limit = limitAlongAxis(board, fixed, piece, axis, direction, allowExit);
        for (let step = 1; step <= limit; step += 1) {
          moves.push({ id: piece.id, axis, distance: step * direction });
        }
      }
    }
  }
  return moves;
}

export function moveBlock(board, id, axis, distance) {
  if (!Number.isInteger(distance) || distance === 0
    || Math.abs(distance) > slideLimit(board, id, axis, Math.sign(distance))) return null;
  return {
    ...board,
    pieces: board.pieces.map(piece => piece.id === id
      ? { ...piece, position: shift(piece.position, axis, distance) }
      : piece),
  };
}
