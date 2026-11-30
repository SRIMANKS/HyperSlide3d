export const LEVELS_BATCH_MS = 5 * 60 * 1_000;
export const SLICE_SOLVE_BUDGET = Object.freeze({ maxNodes: 100_000, maxMs: 5_000 });
export const LEVEL_DEPTH_RANGE = Object.freeze({ min: 10, max: 15 });
export const MAX_RANKED_LEVELS = 10;
export const SLICE_SEARCH = Object.freeze({
  durationMs: LEVELS_BATCH_MS, maxSolveMs: SLICE_SOLVE_BUDGET.maxMs, depthRange: LEVEL_DEPTH_RANGE, topCount: 3,
});
export const DEEP_SEARCH = Object.freeze({
  durationMs: 10 * 60_000,
  maxSolveMs: 8_000,
  depthRange: Object.freeze({ min: 20, max: null }),
  topCount: MAX_RANKED_LEVELS,
});
