import { CELL_COUNT, CELL_POSITIONS, cellIndex, positionInBounds, SIZE } from '../grid.js';
import { cellsIn, orientBoard, orientations, rotateBox, seededRandom, volume } from '../generation-tools.js';
import { shift } from '../rules.js';
import { DEFAULT_SEED, normalizeChamberConstraints, normalizeSeed } from '../spec.js';
import { planChambers } from './plan.js';

const unit = [1, 1, 1];

function reservedCells(plan) {
  const reserved = new Set();
  const pieces = new Map(plan.pieces.map(piece => [piece.id, piece]));
  const reserve = piece => {
    for (const cell of cellsIn(piece)) {
      if (positionInBounds(cell)) reserved.add(cellIndex(cell));
    }
  };
  for (const piece of pieces.values()) reserve(piece);
  for (const { id, axis, distance } of plan.witness) {
    const direction = Math.sign(distance);
    let piece = pieces.get(id);
    for (let step = 0; step < Math.abs(distance); step += 1) {
      piece = { ...piece, position: shift(piece.position, axis, direction) };
      reserve(piece);
    }
    pieces.set(id, piece);
  }
  return reserved;
}

function pocketPlacements(plan, reserved, constraints) {
  const candidates = [];
  for (const [x, y, z] of CELL_POSITIONS) {
    // The generator can pack the two side pockets without filling the lanes.
    if (y < 2 || (z !== 0 && z !== 3)) continue;
    const position = [x, y, z];
    for (let width = 1; width <= SIZE - x; width += 1) {
      for (let height = 1; height <= SIZE - y; height += 1) {
        const size = [width, height, 1];
        const count = volume(size);
        if (count < constraints.minCells || count > constraints.maxCells) continue;
        const cells = cellsIn({ position, size }).map(cellIndex);
        if (cells.every(cell => plan.open.has(cell) && !reserved.has(cell))) {
          candidates.push({ position, size, cells, count });
        }
      }
    }
  }
  return candidates;
}

function addDistractors(plan, constraints, random) {
  const reserved = reservedCells(plan);
  const shapeWeight = { compact: -0.25, mixed: 0, long: 0.22 }[constraints.shape];
  const sorted = pocketPlacements(plan, reserved, constraints).map(candidate => ({
    ...candidate,
    rank: random() + shapeWeight * Math.max(...candidate.size),
  })).sort((a, b) => b.rank - a.rank);

  let filled = plan.pieces.reduce((total, piece) => total + volume(piece.size), 0);
  const targetFill = Math.round(constraints.fill / 100 * plan.open.size);
  let added = 0;
  const wanted = plan.pieces.length < 6 ? 2 : (random() < 0.75 ? 2 : 1);
  for (const candidate of sorted) {
    if (candidate.cells.some(cell => reserved.has(cell))) continue;
    // Density is a preference. Fill the minimum roster when a pocket fits.
    if (plan.pieces.length >= 6 && filled + candidate.count > targetFill) continue;
    plan.pieces.push({
      id: `block-${added + 1}`,
      position: candidate.position,
      size: candidate.size,
      color: added === 0 ? 'lavender' : 'iris',
    });
    filled += candidate.count;
    for (const cell of candidate.cells) reserved.add(cell);
    added += 1;
    if (added === wanted) break;
  }
  return { filled, added, wanted };
}

function orientMove({ id, axis, distance }, basis) {
  const direction = basis[axis];
  return { id, axis: Math.abs(direction) - 1, distance: distance * Math.sign(direction) };
}

function chooseOrientation(face, random) {
  const index = Math.floor(random() * orientations.length);
  const { basis: faceBasis, face: exitFace } = orientations.find(item => item.face === face) ?? orientations[index];
  const reflection = random() < 0.5 ? -1 : 1;
  const x = faceBasis[0] * reflection;
  const y = faceBasis[1] * (random() < 0.5 ? -1 : 1);
  const transverse = random() < 0.5 ? [x, y] : [y, x];
  return { basis: [...transverse, faceBasis[2]], face: exitFace };
}

export function generateChamberLayout(seedInput, input) {
  const seed = normalizeSeed(seedInput, DEFAULT_SEED);
  const constraints = normalizeChamberConstraints(input);
  const random = seededRandom(seed);
  const orientation = chooseOrientation(constraints.face, random);
  const plan = planChambers(random, constraints.zones);
  const { filled, added, wanted } = addDistractors(plan, constraints, random);
  const board = orientBoard(seed, plan.pieces, plan.exit, orientation);
  board.walls = CELL_POSITIONS.filter(cell => !plan.open.has(cellIndex(cell))).map(position =>
    cellIndex(rotateBox({ position, size: unit }, orientation.basis).position)).sort((a, b) => a - b);
  return {
    board,
    witness: plan.witness.map(move => orientMove(move, orientation.basis)),
    stats: {
      zones: plan.zones,
      doorwayWidth: plan.doorwayWidth,
      wallCells: CELL_COUNT - plan.open.size,
      occupiedCells: filled,
      totalCells: plan.open.size,
      blocks: board.pieces.length - 1,
      distractors: added,
      requestedDistractors: wanted,
    },
  };
}
