import { archiveRanking, writeAtomic } from './save-level-run.js';
import { parseArgs } from 'node:util';
import { runSliceBatch } from '../src/puzzle/slices/batch.js';
import { LEVELS_BATCH_MS, SLICE_SOLVE_BUDGET } from '../src/puzzle/slices/policy.js';

const { values } = parseArgs({
  options: {
    seconds: { type: 'string', default: String(LEVELS_BATCH_MS / 1_000) },
    'solve-ms': { type: 'string', default: String(SLICE_SOLVE_BUDGET.maxMs) },
    'max-nodes': { type: 'string', default: String(SLICE_SOLVE_BUDGET.maxNodes) },
    prefix: { type: 'string', default: 'SLICE-' },
    layout: { type: 'string' },
    out: { type: 'string' },
    'save-dir': { type: 'string' },
    json: { type: 'boolean' },
  },
});

function positiveInteger(name) {
  const number = Number(values[name]);
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`--${name} must be a positive integer.`);
  return number;
}

const result = runSliceBatch({
  durationMs: 1_000 * positiveInteger('seconds'),
  maxSolveMs: positiveInteger('solve-ms'),
  maxNodes: positiveInteger('max-nodes'),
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
