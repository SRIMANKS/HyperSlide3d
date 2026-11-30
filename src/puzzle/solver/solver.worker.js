import { evaluateSlice } from '../slices/ranking.js';
import { SLICE_SOLVE_BUDGET } from '../slices/policy.js';
import { solvePuzzle } from './index.js';

self.addEventListener('message', ({ data: { board, budget, mode, preflight } }) => {
  try {
    if (mode === 'slice') {
      const { solution, ...validation } = evaluateSlice({ board, preflight }, {
        maxNodes: Math.min(budget.maxNodes, SLICE_SOLVE_BUDGET.maxNodes),
        maxMs: Math.min(budget.maxMs, SLICE_SOLVE_BUDGET.maxMs),
      });
      self.postMessage({ result: solution, validation });
    } else {
      self.postMessage({ result: solvePuzzle(board, budget) });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
