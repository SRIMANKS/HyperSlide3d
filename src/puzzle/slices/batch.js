import { SLICE_VERSION, normalizeSliceConstraints } from '../spec.js';
import { generateSlicedLayout } from './generator.js';
import { evaluateSlice, rankLevels } from './ranking.js';
import { LEVEL_DEPTH_RANGE, LEVELS_BATCH_MS, SLICE_SOLVE_BUDGET } from './policy.js';

export function runSliceBatch({
  durationMs = LEVELS_BATCH_MS,
  maxSolveMs = SLICE_SOLVE_BUDGET.maxMs,
  maxNodes = SLICE_SOLVE_BUDGET.maxNodes,
  prefix = 'SLICE-',
  constraints: input,
  onProgress = () => {},
  progressEveryMs = 1_000,
} = {}) {
  const constraints = normalizeSliceConstraints(input);
  const started = performance.now();
  const deadline = started + durationMs;
  const rejected = {};
  const preflightIssues = {};
  const lengths = {};
  let top = [];
  let generated = 0;
  let attempted = 0;
  let solved = 0;
  let eligible = 0;
  let generationMs = 0;
  let solveMs = 0;
  let lastReport = started;
  const snapshot = (complete = false) => ({
    complete, elapsedMs: performance.now() - started, durationMs,
    generated, attempted, solved, eligible, rejected: { ...rejected },
    preflightIssues: { ...preflightIssues }, lengths: { ...lengths },
    averageGenerationMs: generated ? generationMs / generated : 0,
    averageSolveMs: attempted ? solveMs / attempted : 0,
    maxSolveMs, maxNodes, depthRange: LEVEL_DEPTH_RANGE, top,
  });
  while (performance.now() < deadline) {
    const seed = `${prefix}${generated + 1}`;
    const before = performance.now();
    const layout = generateSlicedLayout(seed, constraints);
    generationMs += performance.now() - before;
    generated += 1;
    const remaining = Math.floor(deadline - performance.now());
    if (remaining < 1 && layout.preflight.passed) {
      rejected.deadline = (rejected.deadline ?? 0) + 1;
      break;
    }
    const result = evaluateSlice(layout, { maxNodes, maxMs: Math.min(maxSolveMs, remaining) });
    if (result.solution) {
      attempted += 1;
      solveMs += result.solution.elapsedMs;
      if (result.solution.solvable) {
        solved += 1;
        const length = result.solution.moveCount;
        lengths[length] = (lengths[length] ?? 0) + 1;
      }
    }
    if (result.accepted) {
      eligible += 1;
      top = rankLevels([...top, {
        seed, version: SLICE_VERSION, constraints,
        depth: result.depth, branching: result.branching, score: result.score,
        blocks: layout.stats.blocks,
      }]);
    } else {
      rejected[result.reason] = (rejected[result.reason] ?? 0) + 1;
      for (const issue of result.issues ?? []) preflightIssues[issue] = (preflightIssues[issue] ?? 0) + 1;
    }
    const now = performance.now();
    if (now - lastReport >= progressEveryMs) {
      lastReport = now;
      onProgress(snapshot());
    }
  }
  return snapshot(true);
}
