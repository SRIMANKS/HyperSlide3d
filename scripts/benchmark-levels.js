import { archiveRanking, writeAtomic } from './save-level-run.js';
import { parseArgs } from 'node:util';
import { runSliceBatch } from '../src/puzzle/slices/batch.js';
import { DEEP_SEARCH, MAX_RANKED_LEVELS, SLICE_SEARCH, SLICE_SOLVE_BUDGET } from '../src/puzzle/slices/policy.js';
import { DEEP_SLICE_VERSION, SLICE_VERSION } from '../src/puzzle/spec.js';

const { values } = parseArgs({
  options: {
    deep: { type: 'boolean' },
    seconds: { type: 'string' },
    'solve-ms': { type: 'string' },
    'max-nodes': { type: 'string', default: String(SLICE_SOLVE_BUDGET.maxNodes) },
    'min-depth': { type: 'string' },
    'max-depth': { type: 'string' },
    'top-count': { type: 'string' },
    prefix: { type: 'string', default: 'SLICE-' },
    layout: { type: 'string' },
    out: { type: 'string' },
    'save-dir': { type: 'string' },
    json: { type: 'boolean' },
  },
});

function positiveInteger(name, fallback) {
  const number = Number(values[name] ?? fallback);
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`--${name} must be a positive integer.`);
  return number;
}

const defaults = values.deep ? DEEP_SEARCH : SLICE_SEARCH;
const topCount = positiveInteger('top-count', defaults.topCount);
if (topCount > MAX_RANKED_LEVELS) throw new Error(`--top-count must be at most ${MAX_RANKED_LEVELS}.`);
const min = positiveInteger('min-depth', defaults.depthRange.min);
const max = values['max-depth'] == null ? defaults.depthRange.max : positiveInteger('max-depth');
if (max != null && max < min) throw new Error('--max-depth must be at least --min-depth.');
const result = runSliceBatch({
  version: values.deep ? DEEP_SLICE_VERSION : SLICE_VERSION,
  durationMs: 1_000 * positiveInteger('seconds', defaults.durationMs / 1_000),
  maxSolveMs: positiveInteger('solve-ms', defaults.maxSolveMs),
  maxNodes: positiveInteger('max-nodes'),
  depthRange: { min, max },
  topCount,
  prefix: values.prefix,
  constraints: values.layout ? Object.fromEntries(new URL(values.layout, 'http://localhost').searchParams) : undefined,
  progressEveryMs: 20_000,
  onProgress(progress) {
    if (!values.json) {
      console.error(`${Math.round(progress.elapsedMs / 1_000)}s · ${progress.generated} generated · ${progress.solved} solved · ${progress.eligible} eligible`);
    }
  },
});

const archived = archiveRanking(result, values['save-dir']);
if (values.out) writeAtomic(values.out, `${JSON.stringify(result, null, 2)}\n`);
if (values.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`Ran for ${(result.elapsedMs / 1_000).toFixed(1)}s. Generated ${result.generated}, attempted ${result.attempted}, solved ${result.solved}, eligible ${result.eligible}.`);
  console.log(`Saved ranking to ${archived}`);
  console.log('Rejections:', result.rejected);
  console.log('Preflight issues:', result.preflightIssues);
  console.log('Verified depths:', result.lengths);
  console.table(result.top.map(({ seed, depth, branching, score }) => ({
    seed, depth, branching: branching.toFixed(1), score: score.toFixed(2),
  })));
}
