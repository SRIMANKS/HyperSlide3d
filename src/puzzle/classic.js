import { SIZE, TARGET_ID } from './rules.js';
import { orientations, seededRandom, shuffled, volume, cellsIn, orientBoard } from './generation-tools.js';

export const STARTER_SEED = 'BLOX-01';

function partition(box, reserved, random) {
  const space = volume(box.size);
  const protectedCount = cellsIn(box).filter(cell => reserved.has(cell.join(','))).length;
  if (protectedCount === space) return [];
  if (protectedCount === 0 && (space <= 2 || (space <= 9 && random() < 0.72))) return [box];

  const axes = [0, 1, 2].filter(axis => box.size[axis] > 1);
  const axis = axes[Math.floor(random() * axes.length)];
  const cut = 1 + Math.floor(random() * (box.size[axis] - 1));
  const first = { position: box.position, size: [...box.size] };
  const second = { position: [...box.position], size: [...box.size] };
  first.size[axis] = cut;
  second.position[axis] += cut;
  second.size[axis] -= cut;
  return [...partition(first, reserved, random), ...partition(second, reserved, random)];
}

export function generateClassicPuzzle(input) {
  const seed = input.trim() || STARTER_SEED;
  const random = seededRandom(seed);
  const index = Math.floor(random() * orientations.length);
  const orientation = orientations[seed === STARTER_SEED ? 0 : index];
  const redDepth = random() < 0.5 ? 1 : 2;
  const pieces = [
    { id: TARGET_ID, position: [2, 3, redDepth], size: [1, 1, 1], color: 'red' },
    { id: 'gate', position: [1, 3, 3], size: [2, 1, 1], color: 'ink' },
    { id: 'latch', position: [0, 3, 2], size: [1, 1, 2], color: 'iris' },
  ];
  // Keep three swept volumes clear so every layout has at least one way out.
  const lanes = [
    { position: [0, 2, 2], size: [1, 2, 2] },
    { position: [0, 3, 3], size: [3, 1, 1] },
    { position: [2, 3, redDepth], size: [1, 1, SIZE - redDepth] },
  ];
  const reserved = new Set(lanes.flatMap(cellsIn).map(cell => cell.join(',')));
  const chunks = partition({ position: [0, 0, 0], size: [SIZE, SIZE, SIZE] }, reserved, random);
  const colors = ['blue', 'sky', 'lavender', 'iris', 'ink'];
  let filled = 0;
  for (const chunk of shuffled(chunks, random)) {
    if (filled >= 31 || (volume(chunk.size) === 1 && pieces.length > 8)) continue;
    const id = pieces.length - 2;
    pieces.push({ ...chunk, id: `block-${id}`, color: colors[(id - 1) % colors.length] });
    filled += volume(chunk.size);
  }

  return orientBoard(seed, pieces, [2, 3, 3], orientation);
}
