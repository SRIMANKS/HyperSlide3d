export const SIZE = 4;
export const CELL_COUNT = SIZE ** 3;
export const STRIDES = [1, SIZE, SIZE ** 2];
export const CELL_POSITIONS = Array.from({ length: CELL_COUNT }, (_, cell) =>
  STRIDES.map(stride => Math.floor(cell / stride) % SIZE));
export const CELL_MASKS = Array.from({ length: CELL_COUNT }, (_, cell) => 1n << BigInt(cell));

export function cellIndex([x, y, z]) {
  return x + SIZE * y + SIZE ** 2 * z;
}

export function positionInBounds(position) {
  return Array.isArray(position) && position.length === 3
    && position.every(value => Number.isInteger(value) && value >= 0 && value < SIZE);
}

export function fixedCells(board) {
  return [...(board.walls ?? []), ...(board.voids ?? [])];
}

export function exitPosition({ cell }) {
  return Number.isInteger(cell) ? CELL_POSITIONS[cell] : cell;
}
