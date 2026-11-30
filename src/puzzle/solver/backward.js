import { CELL_POSITIONS, SIZE, STRIDES } from '../grid.js';
import { isExactUndo, OUTSIDE } from './model.js';

export function* exitPatterns(model) {
  const { axis, direction } = model.exit;
  let from = model.exitIndex;
  let reserved = 0n;
  for (let step = 0; ; step += 1) {
    const mask = model.groups[0].masks[from];
    if (!mask) break;
    reserved |= mask;
    yield {
      known: [[from], ...model.groups.slice(1).map(() => [])],
      occupied: mask,
      reserved,
      requiredClear: reserved & ~mask,
      parent: null,
      move: { from, to: OUTSIDE, axis, distance: (step + 1) * direction },
    };
    if (CELL_POSITIONS[from][axis] === (direction > 0 ? 0 : SIZE - 1)) break;
    from -= direction * STRIDES[axis];
  }
}

export function packPattern(model, pattern) {
  let key = pattern.reserved;
  for (const [index, group] of model.groups.entries()) {
    const anchors = pattern.known[index];
    for (let slot = 0; slot < group.count; slot += 1) {
      key = (key << 7n) | BigInt(anchors[slot] ?? OUTSIDE);
    }
  }
  return key;
}

export function matches(model, concrete, pattern) {
  // The known pieces are the only ones allowed on the reserved cells.
  if (concrete.occupied & pattern.requiredClear) return false;
  if (concrete.positions[0] !== pattern.known[0][0]) return false;
  for (let index = 1; index < model.groups.length; index += 1) {
    const anchors = pattern.known[index];
    if (!anchors.length) continue;
    const group = model.groups[index];
    let cursor = group.offset;
    const end = cursor + group.count;
    for (const anchor of anchors) {
      while (cursor < end && concrete.positions[cursor] < anchor) cursor += 1;
      if (cursor === end || concrete.positions[cursor] !== anchor) return false;
      cursor += 1;
    }
  }
  return true;
}

function previousPattern(pattern, groupIndex, replace, to, occupied, swept, move) {
  const known = [...pattern.known];
  const anchors = [...known[groupIndex]];
  if (replace >= 0) anchors[replace] = to;
  else anchors.push(to);
  known[groupIndex] = anchors.sort((a, b) => a - b);
  const reserved = pattern.reserved | swept;
  return { known, occupied, reserved, requiredClear: reserved & ~occupied, parent: pattern, move };
}

// A backward node represents every arrangement of the untracked blocks
// that avoids the suffix's swept cells. The tracked anchors make that
// suffix replayable without enumerating every possible final arrangement.
export function* predecessors(model, pattern) {
  for (const [index, group] of model.groups.entries()) {
    const known = pattern.known[index];
    for (const [slot, from] of known.entries()) {
      const others = pattern.occupied ^ group.masks[from];
      for (const slide of group.slides[from]) {
        const { to, axis, distance, swept, mask } = slide;
        if ((swept & others) || isExactUndo(pattern.move, to, from)) continue;
        yield previousPattern(pattern, index, slot, to, others | mask, swept,
          { from: to, to: from, axis, distance: -distance });
      }
    }
    if (known.length === group.count) continue;

    for (let from = 0; from < group.masks.length; from += 1) {
      const mask = group.masks[from];
      // If the block could stay at its earlier anchor for the entire suffix,
      // this extra move is unnecessary for every completion of the pattern.
      if (!(mask & pattern.reserved) || (mask & pattern.occupied)) continue;
      for (const { to, axis, distance, swept } of group.slides[from]) {
        if ((swept & pattern.occupied) || (group.masks[to] & pattern.reserved)) continue;
        yield previousPattern(pattern, index, -1, from, pattern.occupied | mask, swept,
          { from, to, axis, distance });
      }
    }
  }
}
