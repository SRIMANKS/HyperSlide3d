import { validateLevel } from '../chambers/validation.js';
import { availableSlides, moveBlock } from '../rules.js';
import { moveDirections } from './preflight.js';
import { LEVEL_DEPTH_RANGE, SLICE_SOLVE_BUDGET } from './policy.js';

function directionKey({ id, axis, distance }) {
  return `${id}/${axis}/${Math.sign(distance)}`;
}

export function solutionBranching(board, path) {
  let state = board;
  let alternatives = 0;
  let previous;
  for (const move of path) {
    const choices = moveDirections(availableSlides(state));
    choices.delete(directionKey(move));
    if (previous) choices.delete(directionKey({ ...previous, distance: -previous.distance }));
    alternatives += choices.size;
    state = moveBlock(state, move.id, move.axis, move.distance);
    previous = move;
  }
  return path.length ? alternatives / path.length : 0;
}

export function evaluateSlice(layout, {
  maxNodes = SLICE_SOLVE_BUDGET.maxNodes,
  maxMs = SLICE_SOLVE_BUDGET.maxMs,
  depthRange = LEVEL_DEPTH_RANGE,
  collectTrace = false,
  onProgress,
} = {}) {
  if (!layout.preflight.passed) return { accepted: false, reason: 'preflight', issues: layout.preflight.issues, solution: null };
  const verification = validateLevel(layout.board, { maxNodes, maxMs, balanceFrontiers: true, collectTrace, onProgress });
  if (!verification.accepted) return verification;
  const depth = verification.solution.moveCount;
  if (depth < depthRange.min || (depthRange.max != null && depth > depthRange.max)) {
    return { ...verification, accepted: false, reason: 'depth' };
  }
  const branching = solutionBranching(layout.board, verification.solution.path);
  const score = depth + 1.5 * Math.log2(1 + branching);
  return { ...verification, depth, branching, score };
}

export function rankLevels(levels, limit = 3) {
  return [...levels].sort((a, b) => b.score - a.score || b.depth - a.depth
    || b.branching - a.branching || a.seed.localeCompare(b.seed)).slice(0, limit);
}
