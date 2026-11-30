import { orientBoard, orientations, rotateBox, seededRandom } from '../generation-tools.js';
import { CELL_COUNT, CELL_MASKS, CELL_POSITIONS, STRIDES, cellIndex } from '../grid.js';
import { TARGET_ID } from '../rules.js';
import { exitPatterns } from '../solver/backward.js';
import { compilePuzzle, concreteSlides, moveAnchor, packPositions } from '../solver/model.js';
import { normalizeDeepConstraints, normalizeSeed, SLICE_SEED } from '../spec.js';
import { sliceVolume } from './partition.js';
import { preflightSlices } from './preflight.js';

const COLORS = ['blue', 'sky', 'lavender', 'iris', 'ink'];
const STATE_LIMIT = 5_000;
const CANDIDATE_LIMIT = 24;
const MIN_CANDIDATE_DEPTH = 6;
const TRANSVERSE_BASES = [-1, 1].flatMap(x => [-2, 2].flatMap(y => [[x, y, 3], [y, x, 3]]));

function packAtExit(seed, exit, constraints, random) {
  const exitIndex = cellIndex(exit);
  const [x, y, z] = STRIDES;
  const holes = [exitIndex - x, exitIndex + x, exitIndex - y, exitIndex + y, exitIndex - z];
  const reserved = CELL_MASKS[exitIndex] | CELL_MASKS[holes[Math.floor(random() * holes.length)]];
  const slices = sliceVolume(reserved, constraints, random)
    .map(slice => ({ ...slice, rank: random() + 0.08 * slice.cells }))
    .sort((a, b) => b.rank - a.rank);
  const pieces = [{ id: TARGET_ID, position: exit, size: [1, 1, 1], color: 'red' }];
  const targetFill = Math.round(constraints.fill / 100 * CELL_COUNT);
  let filled = 1;
  for (const { position, size, cells } of slices) {
    if (pieces.length === 16 || filled + cells > targetFill) continue;
    pieces.push({ id: `block-${pieces.length}`, position, size, color: COLORS[(pieces.length - 1) % COLORS.length] });
    filled += cells;
  }
  return { board: orientBoard(seed, pieces, exit, orientations[0]), filled };
}

function enumerateComponent(model) {
  const start = { positions: model.positions, occupied: model.occupied, links: [], depth: 0 };
  const nodes = [start];
  const seen = new Map([[packPositions(start.positions), start]]);
  const goals = [];
  const exitClearance = new Map([...exitPatterns(model)].map(pattern => [pattern.known[0][0], pattern.requiredClear]));
  for (const node of nodes) {
    const clearance = exitClearance.get(node.positions[0]);
    if (clearance != null && !(clearance & node.occupied)) {
      node.depth = 1;
      goals.push(node);
    }
    for (const { slot, group, others, slide } of concreteSlides(model, node)) {
      const positions = moveAnchor(node.positions, group, slot, slide.to);
      const key = packPositions(positions);
      let adjacent = seen.get(key);
      if (!adjacent) {
        if (nodes.length === STATE_LIMIT) return null;
        adjacent = { positions, occupied: others | slide.mask, links: [], depth: 0 };
        seen.set(key, adjacent);
        nodes.push(adjacent);
      }
      node.links.push(adjacent);
    }
  }
  // Every slide is reversible inside the board. Starting at every position
  // with an immediate exit makes the distances exact, including the exit move.
  for (const node of goals) {
    for (const adjacent of node.links) {
      if (adjacent.depth) continue;
      adjacent.depth = node.depth + 1;
      goals.push(adjacent);
    }
  }
  return goals;
}

function pieceLayout(model, positions) {
  const pieces = [];
  for (const { offset, count, size } of model.groups) {
    for (let slot = offset; slot < offset + count; slot += 1) {
      const index = pieces.length;
      pieces.push({
        position: CELL_POSITIONS[positions[slot]], size,
        id: index ? `block-${index}` : TARGET_ID,
        color: index ? COLORS[(index - 1) % COLORS.length] : 'red',
      });
    }
  }
  return pieces;
}

function layoutSignature(pieces, exit) {
  // Ignore piece labels and symmetry around the exit axis.
  return TRANSVERSE_BASES.map(basis => {
    const positions = pieces.map(piece => {
      const box = rotateBox(piece, basis);
      return `${cellIndex(box.position)}/${box.size.join('')}`;
    });
    const { position } = rotateBox({ position: exit, size: [1, 1, 1] }, basis);
    return [cellIndex(position), positions[0], ...positions.slice(1).sort()].join(':');
  }).sort()[0];
}

export function generateDeepLayout(seedInput, input) {
  const seed = normalizeSeed(seedInput, SLICE_SEED);
  const constraints = normalizeDeepConstraints(input);
  const random = seededRandom(seed);
  const exit = [1 + Math.floor(random() * 2), 1 + Math.floor(random() * 2), 3];
  const { board: start, filled } = packAtExit(seed, exit, constraints, random);
  if (start.pieces.length < 6 || filled < Math.ceil(CELL_COUNT * 0.55)) return { reason: 'packing' };
  const model = compilePuzzle(start);
  const nodes = enumerateComponent(model);
  if (!nodes) return { reason: 'state-limit' };
  const firstDepth = Math.min(constraints.scramble, nodes.at(-1).depth);
  const orientation = orientations.find(item => item.face === constraints.face)
    ?? orientations[Math.floor(random() * orientations.length)];
  let checked = 0;
  for (let index = nodes.length - 1; index >= 0 && checked < CANDIDATE_LIMIT; index -= 1) {
    const node = nodes[index];
    if (node.depth > firstDepth) continue;
    if (node.depth < MIN_CANDIDATE_DEPTH) break;
    checked += 1;
    const pieces = pieceLayout(model, node.positions);
    const board = orientBoard(seed, pieces, exit, orientation);
    const preflight = preflightSlices(board, constraints);
    if (!preflight.passed) continue;
    return {
      board, preflight, signature: layoutSignature(pieces, exit), depth: node.depth,
      stats: { occupiedCells: filled, totalCells: CELL_COUNT, blocks: pieces.length - 1 },
    };
  }
  return { reason: 'no-deep-start' };
}
