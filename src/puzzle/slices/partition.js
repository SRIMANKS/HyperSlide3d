import { cellIndex, CELL_MASKS, SIZE } from '../grid.js';
import { cellsIn, volume } from '../generation-tools.js';

function maskOf(box) {
  return cellsIn(box).reduce((bits, cell) => bits | CELL_MASKS[cellIndex(cell)], 0n);
}

function cutBox(box, axis, offset) {
  const first = { position: box.position, size: [...box.size] };
  const second = { position: [...box.position], size: [...box.size] };
  first.size[axis] = offset;
  second.position[axis] += offset;
  second.size[axis] -= offset;
  return [first, second];
}

export function sliceVolume(reserved, constraints, random) {
  const slices = [];
  const shapeBias = { compact: -0.23, mixed: 0, long: 0.17 }[constraints.shape];

  function divide(box) {
    const mask = maskOf(box);
    if ((mask & reserved) === mask) return;
    const cells = volume(box.size);
    const clear = !(mask & reserved);
    if (clear && cells < constraints.minCells) return;
    if (clear && cells <= constraints.maxCells) {
      const aspect = Math.max(...box.size) / Math.min(...box.size);
      const chance = 0.79 + shapeBias * (aspect - 1);
      if (cells < 2 * constraints.minCells || random() < chance) {
        slices.push({ ...box, cells, mask });
        return;
      }
    }
    let bestCut;
    let bestScore = -Infinity;
    for (const [axis, length] of box.size.entries()) {
      for (let offset = 1; offset < length; offset += 1) {
        const smallest = cells / length * Math.min(offset, length - offset);
        const score = random() + 0.17 * Number(smallest >= constraints.minCells);
        if (score > bestScore) {
          bestScore = score;
          bestCut = [axis, offset];
        }
      }
    }
    if (bestCut) {
      for (const half of cutBox(box, ...bestCut)) divide(half);
    }
  }

  divide({ position: [0, 0, 0], size: [SIZE, SIZE, SIZE] });
  return slices;
}
