import { SLICE_SOLVE_BUDGET } from '../puzzle/slices/policy.js';
import { solvePuzzle } from '../puzzle/solver/index.js';

self.addEventListener('message', ({ data: board }) => {
  try {
    const result = solvePuzzle(board, { ...SLICE_SOLVE_BUDGET, balanceFrontiers: true });
    self.postMessage(result.moveCount);
  } catch {
    self.postMessage(null);
  }
});
