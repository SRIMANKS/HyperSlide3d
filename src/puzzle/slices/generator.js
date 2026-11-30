import { CELL_COUNT, CELL_MASKS, cellIndex } from '../grid.js';
import { orientBoard, orientations, seededRandom } from '../generation-tools.js';
import { availableSlides, coversCell, moveBlock, shift, TARGET_ID } from '../rules.js';
import { normalizeSeed, normalizeSliceConstraints, SLICE_SEED } from '../spec.js';
import { sliceVolume } from './partition.js';
import { preflightSlices } from './preflight.js';

const COLORS = ['blue', 'sky', 'lavender', 'iris', 'ink'];
const FRONT = orientations[0];
const ATTEMPTS = 5;

function packedSlices(seed, exit, constraints, random) {
  const [x, y] = exit;
  const clearance = [exit, [x, y, 2], [x, y, 1], [3 - x, y, 1], [3 - x, 3 - y, 1]];
  const reserved = clearance.reduce((bits, cell) => bits | CELL_MASKS[cellIndex(cell)], 0n);
  const slices = sliceVolume(reserved, constraints, random)
    .map(slice => ({ ...slice, rank: random() + 0.065 * slice.cells }))
    .sort((a, b) => b.rank - a.rank);
  const pieces = [{ id: TARGET_ID, position: exit, size: [1, 1, 1], color: 'red' }];
  const targetFill = Math.round(constraints.fill / 100 * CELL_COUNT);
  let filled = 1;
  for (const { position, size, cells } of slices) {
    if (pieces.length >= 13 || filled + cells > targetFill) continue;
    pieces.push({ id: `block-${pieces.length}`, position, size, color: COLORS[(pieces.length - 1) % COLORS.length] });
    filled += cells;
  }
  return { board: orientBoard(seed, pieces, exit, FRONT), filled };
}

function stateKey(pieces, move) {
  return pieces.map(piece => cellIndex(piece.id === move?.id
    ? shift(piece.position, move.axis, move.distance) : piece.position)).join(',');
}

function candidateScore(board, routeLength) {
  const { cell } = board.exit;
  const [target, ...others] = board.pieces;
  const offset = target.position.filter((coordinate, axis) => axis !== 2 && coordinate !== cell[axis]).length;
  const distance = target.position.reduce((sum, coordinate, axis) => sum + Math.abs(coordinate - cell[axis]), 0);
  const blockedExit = others.some(piece => coversCell(piece, cell));
  const open = availableSlides(board, { allowExit: false });
  const redChoices = open.filter(move => move.id === TARGET_ID).length;
  return 5 * offset + 1.3 * distance + 8 * Number(blockedExit)
    - 0.85 * redChoices + 0.14 * routeLength - 0.12 * Math.abs(open.length - 18);
}

function scramble(start, constraints, random) {
  let board = start;
  const route = [];
  const seen = new Set([stateKey(board.pieces)]);
  let best;
  for (let step = 0; step < constraints.scramble; step += 1) {
    const previous = route.at(-1);
    const moves = availableSlides(board, { allowExit: false })
      .filter(move => (move.id !== previous?.id || move.axis !== previous.axis)
        && !seen.has(stateKey(board.pieces, move)));
    if (!moves.length) break;
    let chosen;
    let bestRank = -Infinity;
    for (const move of moves) {
      const piece = board.pieces.find(candidate => candidate.id === move.id);
      const next = shift(piece.position, move.axis, move.distance);
      let rank = random();
      if (move.id === TARGET_ID) {
        rank += step === 0 ? 2 : 0.12;
        const goal = board.exit.cell[move.axis];
        rank += 0.09 * (Math.abs(next[move.axis] - goal) - Math.abs(piece.position[move.axis] - goal));
      } else if (coversCell({ ...piece, position: next }, board.exit.cell)) {
        rank += 0.22;
      }
      if (rank > bestRank) {
        bestRank = rank;
        chosen = move;
      }
    }
    board = moveBlock(board, chosen.id, chosen.axis, chosen.distance);
    route.push(chosen);
    seen.add(stateKey(board.pieces));
    if (step + 1 < Math.floor(constraints.scramble / 2)) continue;
    const preflight = preflightSlices(board, constraints);
    const score = candidateScore(board, route.length) - preflight.issues.length * 20;
    if (!best || score > best.score) best = { board, route: [...route], score };
  }
  return best ?? { board, route, score: candidateScore(board, route.length) - 100 };
}

export function generateSlicedLayout(seedInput, input) {
  const seed = normalizeSeed(seedInput, SLICE_SEED);
  const constraints = normalizeSliceConstraints(input);
  const random = seededRandom(seed);
  const index = Math.floor(random() * orientations.length);
  const orientation = orientations.find(item => item.face === constraints.face) ?? orientations[index];
  const exit = [1 + Math.floor(random() * 2), 1 + Math.floor(random() * 2), 3];
  let best;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const { board, filled } = packedSlices(seed, exit, constraints, random);
    const result = scramble(board, constraints, random);
    const score = result.score + 15 * filled / CELL_COUNT;
    if (!best || score > best.score) best = { ...result, filled, score };
  }
  const board = orientBoard(seed, best.board.pieces, exit, orientation);
  const reverseMoves = best.route.slice().reverse().map(({ id, axis, distance }) => {
    const direction = orientation.basis[axis];
    return { id, axis: Math.abs(direction) - 1, distance: -distance * Math.sign(direction) };
  });
  return {
    board,
    reverseMoves,
    preflight: preflightSlices(board, constraints),
    stats: { occupiedCells: best.filled, totalCells: CELL_COUNT, blocks: board.pieces.length - 1, scrambleSlides: reverseMoves.length },
  };
}
