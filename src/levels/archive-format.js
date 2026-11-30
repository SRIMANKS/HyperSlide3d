import { normalizeSeed, normalizeSliceConstraints, SLICE_VERSION, writeSpec } from '../puzzle/spec.js';

const FORMAT = 'blox-level-archive';
const SCHEMA_VERSION = 1;

function isRankedLevel(level) {
  if (level?.version !== SLICE_VERSION || !level.constraints) return false;
  const normalized = normalizeSliceConstraints(level.constraints);
  return typeof level.seed === 'string' && level.seed.length > 0 && normalizeSeed(level.seed) === level.seed
    && Object.entries(normalized).every(([key, value]) => level.constraints[key] === value)
    && Number.isInteger(level.depth) && level.depth > 0
    && Number.isInteger(level.blocks) && level.blocks >= 0
    && Number.isFinite(level.branching) && level.branching >= 0 && Number.isFinite(level.score);
}

export function isSavedRun(run) {
  const batch = run?.batch;
  return typeof run?.id === 'string' && /^[a-z0-9-]{1,100}$/i.test(run.id)
    && (run.savedAt === null || (typeof run.savedAt === 'string' && Number.isFinite(Date.parse(run.savedAt))))
    && batch?.complete === true
    && ['elapsedMs', 'durationMs', 'generated', 'solved', 'eligible'].every(key =>
      batch[key] == null || (Number.isFinite(batch[key]) && batch[key] >= 0))
    && Array.isArray(batch.top) && batch.top.length <= 3
    && batch.top.every(isRankedLevel) && new Set(batch.top.map(level => writeSpec(level))).size === batch.top.length;
}

export function makeSavedRun(batch, id, savedAt = new Date().toISOString()) {
  const run = { id, savedAt, batch };
  if (!isSavedRun(run)) throw new Error('This ranking could not be saved.');
  return run;
}

export function encodeArchive(runs) {
  return `${JSON.stringify({ format: FORMAT, schemaVersion: SCHEMA_VERSION, runs }, null, 2)}\n`;
}

export function decodeArchive(text) {
  const archive = JSON.parse(text);
  if (archive?.format !== FORMAT || archive.schemaVersion !== SCHEMA_VERSION || !Array.isArray(archive.runs)
    || !archive.runs.length || !archive.runs.every(isSavedRun)) {
    throw new Error('Choose a compatible Hyperslide3D level archive.');
  }
  return archive.runs;
}
