import { SIZE, TARGET_ID, availableSlides, coversCell, moveBlock, sameCell, shift } from './rules.js';
import { cellsIn, orientBoard, orientations, seededRandom, volume } from './generation-tools.js';
import { normalizeConstraints, normalizeSeed, SCRAMBLE_SEED } from './spec.js';

const CELL_COUNT = SIZE ** 3;
const SEARCH_ATTEMPTS = 9;
const COLORS = ['blue', 'sky', 'lavender', 'iris', 'ink'];
const FRONT = orientations[0];

function cellMask([x, y, z]) {
  return 1n << BigInt((x * SIZE + y) * SIZE + z);
}

function catalogue() {
  const placements = [];
  for (let x = 0; x < SIZE; x += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      for (let z = 0; z < SIZE; z += 1) {
        for (let width = 1; width <= SIZE - x; width += 1) {
          for (let height = 1; height <= SIZE - y; height += 1) {
            for (let depth = 1; depth <= SIZE - z; depth += 1) {
              const size = [width, height, depth];
              const count = volume(size);
              if (count > 16) continue;
              const position = [x, y, z];
              const mask = cellsIn({ position, size }).reduce((bits, cell) => bits | cellMask(cell), 0n);
              const aspect = Math.max(...size) / Math.min(...size);
              placements.push({ position, size, mask, count, aspect });
            }
          }
        }
      }
    }
  }
  return placements;
}

const placements = catalogue();

function packedBoard(seed, cell, constraints, random, options) {
  const [x, y] = cell;
  const adjacentX = x === 1 ? 2 : 1;
  const adjacentY = y === 1 ? 2 : 1;
  // Leave room to move the target off the exit line before scrambling.
  const clearance = [cell, [x, y, 2], [x, y, 1], [adjacentX, y, 1], [adjacentX, adjacentY, 1]];
  let occupied = clearance.reduce((mask, point) => mask | cellMask(point), 0n);
  const targetFill = Math.round(constraints.fill / 100 * CELL_COUNT);
  const pieces = [{ id: TARGET_ID, position: cell, size: [1, 1, 1], color: 'red' }];
  const shapeWeight = { compact: -0.23, mixed: 0, long: 0.19 }[constraints.shape];
  const ordered = options
    .filter(placement => !(occupied & placement.mask))
    .map(placement => ({
      placement,
      priority: random() + shapeWeight * placement.aspect + 0.035 * placement.count,
    }))
    .sort((first, second) => second.priority - first.priority);

  let filled = 1;
  for (const { placement } of ordered) {
    const { position, size, mask, count } = placement;
    if (occupied & mask || filled + count > targetFill) continue;
    pieces.push({
      id: `block-${pieces.length}`,
      position,
      size,
      color: COLORS[(pieces.length - 1) % COLORS.length],
    });
    occupied |= mask;
    filled += count;
  }
  const board = { seed, basis: FRONT.basis, pieces, exit: { cell, axis: 2, direction: 1, face: FRONT.face } };
  return { board, filled };
}

// Each perpendicular axis needs its own slide. The target also needs an exit
// slide, and a block occupying the opening must be moved at least once.
function minimumMoves(board) {
  const { exit, pieces } = board;
  const target = pieces[0];
  const offsets = target.position.filter((coordinate, axis) =>
    axis !== exit.axis && coordinate !== exit.cell[axis]).length;
  const exitBlocker = pieces.find(piece => piece.id !== TARGET_ID && coversCell(piece, exit.cell));
  let minimum = 1 + offsets + Number(Boolean(exitBlocker));
  if (!sameCell(target.position, exit.cell)) {
    const adjacent = [0, 1, 2].flatMap(axis => [-1, 1].map(step => shift(target.position, axis, step)))
      .filter(cell => cell.every(value => value >= 0 && value < SIZE));
    const sealed = adjacent.every(cell => pieces.some(piece =>
      piece !== target && piece !== exitBlocker && coversCell(piece, cell)));
    if (sealed) minimum += 1;
  }
  return minimum;
}

function stateKey(pieces, move) {
  return pieces.map(piece => (
    piece.id === move?.id ? shift(piece.position, move.axis, move.distance) : piece.position
  ).join('')).join('');
}

function scrambleBoard(start, steps, random) {
  let board = start;
  const route = [];
  const seen = new Set([stateKey(board.pieces)]);
  let best = { board, route: [], minimum: 1, score: 16 };
  for (let step = 0; step < steps; step += 1) {
    const previous = route.at(-1);
    const moves = availableSlides(board, { allowExit: false })
      .filter(move => (move.id !== previous?.id || move.axis !== previous.axis)
        && !seen.has(stateKey(board.pieces, move)));
    if (moves.length === 0) break;
    const target = board.pieces[0];
    const { cell } = board.exit;
    let chosen;
    let highest = -Infinity;
    for (const move of moves) {
      let priority = random();
      const piece = board.pieces.find(item => item.id === move.id);
      const position = shift(piece.position, move.axis, move.distance);
      if (move.id === TARGET_ID) {
        priority += sameCell(target.position, cell) ? 1 : 0.07;
        if (move.axis !== 2) {
          priority += position[move.axis] === cell[move.axis] ? -0.28 : 0.22;
        } else {
          priority += position[2] < cell[2] ? 0.08 : -0.45;
        }
      } else if (coversCell({ ...piece, position }, cell) && !coversCell(piece, cell)) {
        priority += 0.32;
      }
      if (priority > highest) {
        highest = priority;
        chosen = move;
      }
    }
    board = moveBlock(board, chosen.id, chosen.axis, chosen.distance);
    route.push(chosen);
    seen.add(stateKey(board.pieces));
    const minimum = minimumMoves(board);
    const distance = board.pieces[0].position.reduce((total, coordinate, axis) =>
      total + Math.abs(coordinate - cell[axis]), 0);
    const score = minimum * 16 + route.length + distance * 0.65;
    if (score > best.score) best = { board, route: [...route], minimum, score };
  }
  return best;
}

function reverseRoute(route, orientation) {
  return [...route].reverse().map(({ id, axis, distance }) => {
    const direction = orientation.basis[axis];
    return { id, axis: Math.abs(direction) - 1, distance: -distance * Math.sign(direction) };
  });
}

export function generateLayout(seedInput, input) {
  const seed = normalizeSeed(seedInput, SCRAMBLE_SEED);
  const constraints = normalizeConstraints(input);
  const random = seededRandom(seed);
  const orientationIndex = Math.floor(random() * orientations.length);
  const orientation = orientations.find(({ face }) => face === constraints.face) ?? orientations[orientationIndex];
  const cell = [1 + Math.floor(random() * 2), 1 + Math.floor(random() * 2), SIZE - 1];
  const options = placements.filter(({ count }) => count >= constraints.minCells && count <= constraints.maxCells);
  let best;
  for (let attempt = 0; attempt < SEARCH_ATTEMPTS; attempt += 1) {
    const packed = packedBoard(seed, cell, constraints, random, options);
    const result = scrambleBoard(packed.board, constraints.scramble, random);
    const score = result.score + packed.filled * 0.35;
    if (!best || score > best.score) best = { ...result, score, filled: packed.filled };
    if (best.minimum >= 5 && best.route.length === constraints.scramble
      && best.filled === Math.round(constraints.fill / 100 * CELL_COUNT)) break;
  }
  return {
    board: orientBoard(seed, best.board.pieces, cell, orientation),
    reverseMoves: reverseRoute(best.route, orientation),
    stats: {
      occupiedCells: best.filled,
      totalCells: CELL_COUNT,
      blocks: best.board.pieces.length - 1,
      minMoves: best.minimum,
      scrambleSlides: best.route.length,
    },
  };
}
