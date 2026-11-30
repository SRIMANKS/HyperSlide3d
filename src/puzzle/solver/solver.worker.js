import { evaluateSlice } from '../slices/ranking.js';
import { DEEP_SEARCH, LEVEL_DEPTH_RANGE, SLICE_SOLVE_BUDGET } from '../slices/policy.js';
import { solvePuzzle } from './index.js';

self.addEventListener('message', ({ data: { board, budget, mode, preflight } }) => {
  try {
    if (mode === 'slice' || mode === 'deep') {
      const deep = mode === 'deep';
      const { solution, ...validation } = evaluateSlice({ board, preflight }, {
        maxNodes: Math.min(budget.maxNodes, SLICE_SOLVE_BUDGET.maxNodes),
        maxMs: Math.min(budget.maxMs, deep ? DEEP_SEARCH.maxSolveMs : SLICE_SOLVE_BUDGET.maxMs),
        depthRange: deep ? DEEP_SEARCH.depthRange : LEVEL_DEPTH_RANGE,
      });
      self.postMessage({ result: solution, validation });
    } else {
      self.postMessage({ result: solvePuzzle(board, budget) });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
