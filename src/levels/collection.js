import { depthLabel, DIFFICULTIES, normalPuzzle } from '../puzzle/difficulty.js';
import { SLICE_VERSION, writeSpec } from '../puzzle/spec.js';
import { isSavedRun, makeSavedRun } from './archive-format.js';
import curated from './curated.json' with { type: 'json' };
import deepArchive from './deep-collection.json' with { type: 'json' };
import mediumArchive from './medium-collection.json' with { type: 'json' };
import medium75Archive from './medium-75-collection.json' with { type: 'json' };

import normal from './normal-collection.json' with { type: 'json' };

const prefix = `blox-ranked-run-v${SLICE_VERSION}:`;
const legacyKey = `blox-levels-v${SLICE_VERSION}`;
const builtIn = { id: 'built-in-clear', savedAt: null, batch: curated };
const builtInDeep = { ...deepArchive.runs[0], savedAt: null, collection: 'hard', title: 'Very Hard collection (52–67 moves)' };
const builtInMedium = { ...mediumArchive.runs[0], savedAt: null, collection: 'medium', title: 'Classic collection (20–35 moves)' };
const builtInMedium75 = { ...medium75Archive.runs[0], savedAt: null, collection: 'medium-75', title: '75% fill collection (20–34 moves)' };
const normalRuns = Object.entries(DIFFICULTIES).map(([tier, { label, depth }]) => ({
  id: `built-in-${tier}`, savedAt: null, collection: `normal-${tier}`, title: `${label} · ${depthLabel(depth)}`,
  batch: { complete: true, top: normal[tier].map(level => ({ ...normalPuzzle(tier, level.seed), ...level })) },
}));
const builtIns = [...normalRuns, builtIn, builtInMedium, builtInMedium75, builtInDeep];
const builtInIds = new Set(builtIns.map(run => run.id));
const memory = new Map();

function readLocalRuns() {
  const runs = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const run = JSON.parse(localStorage.getItem(key));
        if (isSavedRun(run) && key === prefix + run.id) runs.push(run);
      } catch {
        // A damaged entry does not hide any other saved run.
      }
    }
    const previous = { id: 'previous-ranking', savedAt: null, batch: JSON.parse(localStorage.getItem(legacyKey)) };
    if (isSavedRun(previous)) runs.push(previous);
  } catch {
    // The bundled and in-memory runs still work if storage is unavailable.
  }
  return runs;
}

export function loadLevelRuns() {
  const runs = new Map();
  for (const run of [...builtIns, ...readLocalRuns(), ...memory.values()]) {
    if (isSavedRun(run) && !runs.has(run.id)) runs.set(run.id, run);
  }
  return [...runs.values()].sort((a, b) => {
    const byDate = (b.savedAt ?? '').localeCompare(a.savedAt ?? '');
    return byDate || Number(builtInIds.has(a.id)) - Number(builtInIds.has(b.id));
  });
}

export function loadLevelCollection() {
  const runs = loadLevelRuns().filter(run => run.id === builtIn.id || !builtInIds.has(run.id));
  return (runs.find(run => run.batch.top.length)?.batch ?? runs[0]?.batch)
    ?? { complete: false, top: [] };
}

export function findSavedLevel(spec) {
  const key = writeSpec(spec);
  for (const { batch } of loadLevelRuns()) {
    const level = batch.top.find(item => writeSpec(item) === key);
    if (level) return level;
  }
  return null;
}

export function saveLevelRuns(incoming) {
  const known = new Set(loadLevelRuns().map(run => run.id));
  let added = 0;
  let temporary = 0;
  for (const run of incoming) {
    if (!isSavedRun(run) || known.has(run.id)) continue;
    known.add(run.id);
    added += 1;
    try {
      localStorage.setItem(prefix + run.id, JSON.stringify(run));
    } catch {
      memory.set(run.id, run);
      temporary += 1;
    }
  }
  return { added, temporary };
}

export function saveLevelCollection(batch) {
  const run = makeSavedRun(batch, crypto.randomUUID());
  return { run, ...saveLevelRuns([run]) };
}
