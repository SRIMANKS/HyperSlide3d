import { previewPuzzle } from './index.js';
import { TARGET_ID } from './rules.js';
import { generateDeepLayout } from './slices/deep-generator.js';
import { DEEP_SLICE_VERSION } from './spec.js';
import { solutionBranching } from './slices/ranking.js';
import { solvePuzzle } from './solver/index.js';

export function exploreCandidate(spec, { min, max }, seen = new Set()) {
  const { board, stats, preflight, depth, signature } = spec.version === DEEP_SLICE_VERSION
    ? generateDeepLayout(spec.seed, spec.constraints) : previewPuzzle(spec);
  const inRange = moves => moves >= min && (max == null || moves <= max);
  if (!board || preflight?.passed === false || (depth != null && !inRange(depth))) return null;

  const key = signature ?? JSON.stringify([
    board.exit.face,
    ...board.pieces.map(piece => [
      piece.id === TARGET_ID, ...piece.position, ...piece.size,
    ]).sort(),
  ]);
  if (seen.has(key)) return null;
  seen.add(key);

  const solution = solvePuzzle(board, { maxNodes: 100_000, maxMs: 900, balanceFrontiers: true });
  if (!solution.solvable || !inRange(solution.moveCount)) return null;
  const branching = solutionBranching(board, solution.path);
  return {
    ...spec,
    depth: solution.moveCount,
    branching,
    score: solution.moveCount + 1.5 * Math.log2(1 + branching),
    blocks: stats.blocks,
    fill: Math.round(100 * stats.occupiedCells / stats.totalCells),
    face: board.exit.face,
  };
}
