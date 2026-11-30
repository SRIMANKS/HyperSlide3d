import { DEEP_SLICE_VERSION, SLICE_VERSION, normalizeDeepConstraints, normalizeSliceConstraints } from '../spec.js';
import { generateDeepLayout } from './deep-generator.js';
import { generateSlicedLayout } from './generator.js';
import { evaluateSlice, rankLevels } from './ranking.js';
import { DEEP_SEARCH, SLICE_SEARCH, SLICE_SOLVE_BUDGET } from './policy.js';

export function runSliceBatch({
  version = SLICE_VERSION,
  durationMs,
  maxSolveMs,
  maxNodes = SLICE_SOLVE_BUDGET.maxNodes,
  depthRange,
  topCount,
  prefix = 'SLICE-',
  constraints: input,
  onProgress = () => {},
  progressEveryMs = 1_000,
} = {}) {
  const deep = version === DEEP_SLICE_VERSION;
  const defaults = deep ? DEEP_SEARCH : SLICE_SEARCH;
  durationMs ??= defaults.durationMs;
  maxSolveMs ??= defaults.maxSolveMs;
  depthRange ??= defaults.depthRange;
  topCount ??= defaults.topCount;
  const constraints = deep ? normalizeDeepConstraints(input) : normalizeSliceConstraints(input);
  const generate = deep ? generateDeepLayout : generateSlicedLayout;
  const started = performance.now();
  const deadline = started + durationMs;
  const rejected = {};
  const preflightIssues = {};
  const lengths = {};
  const signatures = new Set();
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
    maxSolveMs, maxNodes, depthRange, version, top,
  });
  while (performance.now() < deadline) {
    const seed = `${prefix}${generated + 1}`;
    const before = performance.now();
    const layout = generate(seed, constraints);
    generationMs += performance.now() - before;
    generated += 1;
    const remaining = Math.floor(deadline - performance.now());
    let reason = layout.reason;
    if (!reason && remaining < 1) reason = 'deadline';
    if (!reason && deep && (layout.depth < depthRange.min
      || (depthRange.max != null && layout.depth > depthRange.max))) reason = 'depth';
    if (!reason && signatures.has(layout.signature)) reason = 'duplicate';
    if (!reason && layout.signature) signatures.add(layout.signature);
    const result = reason ? { reason } :
      evaluateSlice(layout, { maxNodes, maxMs: Math.min(maxSolveMs, remaining), depthRange });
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
        seed, version, constraints,
        depth: result.depth, branching: result.branching, score: result.score,
        blocks: layout.stats.blocks,
      }], topCount);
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
