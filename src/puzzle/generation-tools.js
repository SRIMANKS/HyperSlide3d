import { SIZE } from './rules.js';

export const orientations = [
  { basis: [1, 2, 3], face: 'Front' },
  { basis: [-1, 2, -3], face: 'Back' },
  { basis: [-3, 2, 1], face: 'Right' },
  { basis: [3, 2, -1], face: 'Left' },
  { basis: [1, -3, 2], face: 'Top' },
  { basis: [1, 3, -2], face: 'Bottom' },
];

export function seededRandom(seed) {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(items, random) {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

export function volume(size) {
  return size[0] * size[1] * size[2];
}

export function cellsIn({ position, size }) {
  const cells = [];
  for (let x = position[0]; x < position[0] + size[0]; x += 1) {
    for (let y = position[1]; y < position[1] + size[1]; y += 1) {
      for (let z = position[2]; z < position[2] + size[2]; z += 1) {
        cells.push([x, y, z]);
      }
    }
  }
  return cells;
}

export function rotateBox(box, basis) {
  const position = [];
  const size = [];
  basis.forEach((signedAxis, localAxis) => {
    const axis = Math.abs(signedAxis) - 1;
    size[axis] = box.size[localAxis];
    position[axis] = signedAxis > 0
      ? box.position[localAxis]
      : SIZE - box.position[localAxis] - size[axis];
  });
  return { ...box, position, size };
}

export function orientBoard(seed, pieces, cell, { basis, face }) {
  return {
    seed,
    basis,
    pieces: pieces.map(piece => rotateBox(piece, basis)),
    exit: {
      cell: rotateBox({ position: cell, size: [1, 1, 1] }, basis).position,
      axis: Math.abs(basis[2]) - 1,
      direction: Math.sign(basis[2]),
      face,
    },
  };
}
