import { evaluateSlice } from '../slices/ranking.js';
import { DEEP_SEARCH, LEVEL_DEPTH_RANGE, SLICE_SOLVE_BUDGET } from '../slices/policy.js';
import { solvePuzzle } from './index.js';

self.addEventListener('message', ({ data: { board, budget, mode, preflight } }) => {
  try {
    const trace = { collectTrace: true, onProgress: progress => self.postMessage({ progress }) };
    const sliced = mode === 'slice' || mode === 'deep';
    if (sliced && preflight?.passed) {
      const deep = mode === 'deep';
      const { solution, ...validation } = evaluateSlice({ board, preflight }, {
        maxNodes: Math.min(budget.maxNodes, SLICE_SOLVE_BUDGET.maxNodes),
        maxMs: Math.min(budget.maxMs, deep ? DEEP_SEARCH.maxSolveMs : SLICE_SOLVE_BUDGET.maxMs),
        depthRange: deep ? DEEP_SEARCH.depthRange : LEVEL_DEPTH_RANGE,
        ...trace,
      });
      self.postMessage({ result: solution, validation });
    } else {
      const result = solvePuzzle(board, { ...budget, ...trace, balanceFrontiers: true });
      const validation = sliced ? { accepted: false, reason: 'preflight', issues: preflight.issues } : null;
      self.postMessage({ result, validation });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
