import { CELL_COUNT, CELL_MASKS, CELL_POSITIONS, STRIDES, cellIndex, exitPosition, fixedCells, positionInBounds } from '../grid.js';
import { SIZE, TARGET_ID, hasEscaped } from '../rules.js';
import { cellsIn } from '../generation-tools.js';

export const OUTSIDE = CELL_COUNT;
const ALL_CELLS = (1n << BigInt(CELL_COUNT)) - 1n;
const edges = STRIDES.map((stride, axis) => {
  let low = 0n;
  let high = 0n;
  for (let cell = 0; cell < CELL_COUNT; cell += 1) {
    if (CELL_POSITIONS[cell][axis] === 0) low |= CELL_MASKS[cell];
    if (CELL_POSITIONS[cell][axis] === SIZE - 1) high |= CELL_MASKS[cell];
  }
  return { low: ALL_CELLS ^ low, high: ALL_CELLS ^ high, shift: BigInt(stride) };
});

function shapeGeometry(size, fixedMask) {
  const masks = CELL_POSITIONS.map(position => {
    if (position.some((value, axis) => value + size[axis] > SIZE)) return 0n;
    const mask = cellsIn({ position, size }).reduce((bits, cell) => bits | CELL_MASKS[cellIndex(cell)], 0n);
    return mask & fixedMask ? 0n : mask;
  });

  const slides = masks.map((mask, from) => {
    if (!mask) return [];
    const entries = [];
    for (let axis = 0; axis < 3; axis += 1) {
      for (const direction of [-1, 1]) {
        let swept = mask;
        const origin = CELL_POSITIONS[from][axis];
        for (let step = 1; ; step += 1) {
          const coordinate = origin + step * direction;
          if (coordinate < 0 || coordinate >= SIZE) break;
          const to = from + step * direction * STRIDES[axis];
          if (!masks[to]) break;
          swept |= masks[to];
          entries.push({ from, to, axis, distance: step * direction, swept, mask: masks[to] });
        }
      }
    }
    return entries;
  });
  return { masks, slides };
}

function validSize(size) {
  return Array.isArray(size) && size.length === 3
    && size.every(value => Number.isInteger(value) && value >= 1 && value <= SIZE);
}

export function compilePuzzle(board) {
  const { pieces, exit } = board;
  const exitCell = exit && exitPosition(exit);
  if (!positionInBounds(exitCell) || ![0, 1, 2].includes(exit.axis)
    || ![-1, 1].includes(exit.direction) || exitCell[exit.axis] !== (exit.direction > 0 ? SIZE - 1 : 0)) {
    throw new RangeError('Exit must point outward from a boundary cell.');
  }
  const target = pieces.find(piece => piece.id === TARGET_ID);
  if (!target || !validSize(target.size) || target.size.some(value => value !== 1)) {
    throw new RangeError('A puzzle needs one 1 × 1 × 1 target cube.');
  }
  const exitIndex = cellIndex(exitCell);
  let fixedMask = 0n;
  for (const cell of fixedCells(board)) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELL_COUNT) throw new RangeError('Invalid fixed cell index.');
    fixedMask |= CELL_MASKS[cell];
  }
  if (fixedMask & CELL_MASKS[exitIndex]) throw new RangeError('A wall or void occupies the exit.');

  const groups = [{ size: target.size, pieces: [target] }];
  const shapes = new Map();
  const ids = new Set([TARGET_ID]);
  for (const piece of pieces) {
    if (piece === target) continue;
    if (!piece.id || ids.has(piece.id) || !validSize(piece.size)) throw new RangeError('Invalid block ID or dimensions.');
    ids.add(piece.id);
    const shape = piece.size.join('x');
    if (!shapes.has(shape)) shapes.set(shape, { size: piece.size, pieces: [] });
    shapes.get(shape).pieces.push(piece);
  }
  groups.push(...[...shapes.values()].sort((left, right) =>
    cellIndex(left.size.map(value => value - 1)) - cellIndex(right.size.map(value => value - 1))));

  const escaped = hasEscaped(board);
  let occupied = 0n;
  const positions = new Uint8Array(pieces.length);
  const slotGroups = [];
  let offset = 0;
  for (const [index, group] of groups.entries()) {
    group.index = index;
    Object.assign(group, shapeGeometry(group.size, fixedMask));
    group.offset = offset;
    group.count = group.pieces.length;
    const anchors = group.pieces.map(piece => {
      if (piece === target && escaped) return OUTSIDE;
      if (!positionInBounds(piece.position)) throw new RangeError('Block anchor is outside the grid.');
      const cell = cellIndex(piece.position);
      const mask = group.masks[cell];
      if (!mask || (occupied & mask)) throw new RangeError('Blocks overlap or occupy a fixed cell.');
      occupied |= mask;
      return cell;
    });
    positions.set(anchors.sort((a, b) => a - b), offset);
    slotGroups.push(...Array(group.count).fill(group));
    offset += group.count;
    delete group.pieces;
  }
  return { exit, exitIndex, fixedMask, groups, slotGroups, positions, occupied, escaped };
}

export function packPositions(positions) {
  let key = 0n;
  let chunk = 0;
  let bits = 0;
  for (const position of positions) {
    chunk = chunk * 64 + position;
    bits += 6;
    if (bits === 48) {
      key = (key << 48n) | BigInt(chunk);
      chunk = 0;
      bits = 0;
    }
  }
  return (key << BigInt(bits)) | BigInt(chunk);
}

export function moveAnchor(positions, group, slot, to) {
  const next = positions.slice();
  const from = next[slot];
  const end = group.offset + group.count - 1;
  if (to > from) {
    while (slot < end && next[slot + 1] < to) {
      next[slot] = next[slot + 1];
      slot += 1;
    }
  } else {
    while (slot > group.offset && next[slot - 1] > to) {
      next[slot] = next[slot - 1];
      slot -= 1;
    }
  }
  next[slot] = to;
  return next;
}

export function* concreteSlides(model, node) {
  for (const [slot, from] of node.positions.entries()) {
    const group = model.slotGroups[slot];
    const others = node.occupied ^ group.masks[from];
    for (const slide of group.slides[from]) {
      if (!(slide.swept & others)) yield { slot, group, others, slide };
    }
  }
}

function reachesExit(start, exit, blocked) {
  if (!blocked) return true;
  let reached = CELL_MASKS[start];
  if (blocked & CELL_MASKS[exit]) return false;
  while (!(reached & CELL_MASKS[exit])) {
    let neighbors = 0n;
    for (const { low, high, shift } of edges) {
      neighbors |= ((reached & low) >> shift) | ((reached & high) << shift);
    }
    const next = reached | (neighbors & ~blocked);
    if (next === reached) return false;
    reached = next;
  }
  return true;
}

// Release a block if it can move while ignoring every previously released
// block. Anything left at the fixed point has no possible first move.
export function frozenDeadEnd(model, node) {
  let pinned = node.occupied;
  const pending = node.positions.map(() => 1);
  let changed;
  do {
    changed = false;
    for (let slot = 0; slot < node.positions.length; slot += 1) {
      if (!pending[slot]) continue;
      const group = model.slotGroups[slot];
      const from = node.positions[slot];
      const others = pinned ^ group.masks[from];
      if (group.slides[from].some(move => !(move.swept & others))) {
        pinned = others;
        pending[slot] = 0;
        changed = true;
      }
    }
  } while (changed);
  const target = node.positions[0];
  return !reachesExit(target, model.exitIndex, model.fixedMask | (pinned & ~CELL_MASKS[target]));
}

export function isExactUndo(previous, from, to) {
  return previous && previous.from === to && previous.to === from;
}
