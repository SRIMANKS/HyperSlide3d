import { cellsIn } from '../generation-tools.js';
import { cellIndex, positionInBounds } from '../grid.js';
import { moveBlock, shift, TARGET_ID } from '../rules.js';
import { solvePuzzle } from '../solver/index.js';

import { CHAMBER_BUDGET } from './policy.js';

function collapseSlides(path) {
  const moves = [];
  for (const move of path) {
    const previous = moves.at(-1);
    if (previous?.id === move.id && previous.axis === move.axis
      && Math.sign(previous.distance) === Math.sign(move.distance)) {
      previous.distance += move.distance;
    } else {
      moves.push({ id: move.id, axis: move.axis, distance: move.distance });
    }
  }
  return moves;
}

function footprint(piece, position = piece.position) {
  return new Set(cellsIn({ ...piece, position }).filter(positionInBounds).map(cellIndex));
}

function sweptCells(piece, move, occupied) {
  const cells = new Set();
  for (let step = 1; step <= Math.abs(move.distance); step += 1) {
    for (const cell of footprint(piece, shift(piece.position, move.axis, step * Math.sign(move.distance)))) {
      if (!occupied.has(cell)) cells.add(cell);
    }
  }
  return cells;
}

export function measureSolution(board, path) {
  const moves = collapseSlides(path);
  const initiallyOccupied = new Set(board.pieces.flatMap(piece => [...footprint(piece)]));
  const vacated = new Map();
  const depthByBlock = new Map();
  let state = board;
  let targetSlides = 0;
  let emptyGlides = 0;
  let blockSwitches = 0;
  let blockingChainDepth = 0;
  for (const [index, move] of moves.entries()) {
    if (index > 0 && moves[index - 1].id !== move.id) blockSwitches += 1;
    const piece = state.pieces.find(item => item.id === move.id);
    const before = footprint(piece);
    const swept = sweptCells(piece, move, before);
    let priorDepth = 0;
    for (const cell of swept) {
      const vacancy = vacated.get(cell);
      if (vacancy && vacancy.id !== move.id) priorDepth = Math.max(priorDepth, vacancy.depth);
    }

    const isTarget = move.id === TARGET_ID;
    const depth = isTarget ? 0 : Math.max(priorDepth + 1, depthByBlock.get(move.id) ?? 0);
    depthByBlock.set(move.id, depth);
    blockingChainDepth = Math.max(blockingChainDepth, depth, priorDepth);
    if (isTarget) {
      targetSlides += 1;
      // Count long glides through space available at the start of the puzzle.
      if (swept.size >= 2 && [...swept].every(cell => !initiallyOccupied.has(cell))) emptyGlides += 1;
    }

    state = moveBlock(state, move.id, move.axis, move.distance);
    if (!state) throw new Error('Solver returned a move that violates the board rules.');
    const after = footprint(state.pieces.find(item => item.id === move.id));
    for (const cell of after) vacated.delete(cell);
    for (const cell of before) {
      if (!after.has(cell)) vacated.set(cell, { id: move.id, depth });
    }
  }

  return {
    macroMoves: moves.length,
    distinctBlocks: depthByBlock.size,
    blockSwitches,
    blockingChainDepth,
    targetSlides,
    emptyGlides,
    glideRatio: targetSlides ? emptyGlides / targetSlides : 0,
  };
}

function difficulty({ macroMoves, blockSwitches, blockingChainDepth }) {
  const score = macroMoves + 0.7 * blockSwitches + 1.4 * Math.max(0, blockingChainDepth - 1);
  const tier = score < 12 ? 'Easy' : score < 16 ? 'Medium' : 'Hard';
  return { score: Math.round(score * 10) / 10, tier };
}

export function validateLevel(board, {
  maxNodes = CHAMBER_BUDGET.maxNodes,
  maxMs = CHAMBER_BUDGET.maxMs,
  minMacroMoves = 4,
  minDistinctBlocks = 3,
  maxGlideRatio = 0.5,
  balanceFrontiers = false,
  collectTrace = false,
  onProgress,
} = {}) {
  const solution = solvePuzzle(board, { maxNodes, maxMs, balanceFrontiers, collectTrace, onProgress });
  if (!solution.solvable) {
    const reason = solution.status === 'budget' ? 'timeout' : 'unsolvable';
    return { accepted: false, reason, tier: null, metrics: null, solution };
  }

  const metrics = measureSolution(board, solution.path);
  let reason = null;
  if (metrics.macroMoves < minMacroMoves || metrics.distinctBlocks < minDistinctBlocks) reason = 'trivial';
  else if (metrics.glideRatio >= maxGlideRatio) reason = 'empty-fluff';
  const rating = difficulty(metrics);
  return {
    accepted: reason === null,
    reason,
    tier: reason ? null : rating.tier,
    metrics: { ...metrics, score: rating.score },
    solution,
  };
}
