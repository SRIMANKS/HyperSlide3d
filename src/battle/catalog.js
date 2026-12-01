import { shuffled } from '../puzzle/generation-tools.js';
import { DEEP_SLICE_VERSION, normalizeSeed, SLICE_VERSION } from '../puzzle/spec.js';
import medium from '../levels/medium-collection.json' with { type: 'json' };
import hard from '../levels/deep-collection.json' with { type: 'json' };

export const ROUND_COUNT = 4;

const archiveLevels = archive => archive.runs[0].batch.top.map(({ seed, depth }) => [seed, depth]);

export const DIFFICULTIES = {
  easy: {
    label: 'Easy', seconds: 120, version: SLICE_VERSION, depth: { min: 5, max: 8 },
    levels: [[2, 7], [3, 6], [6, 6], [9, 7], [15, 8], [20, 8], [32, 5], [35, 5]]
      .map(([id, par]) => [`BATTLE-EASY-${id}`, par]),
  },
  medium: {
    label: 'Medium', seconds: 240, version: DEEP_SLICE_VERSION, depth: { min: 20, max: 35 },
    levels: archiveLevels(medium),
  },
  hard: {
    label: 'Hard', seconds: 420, version: DEEP_SLICE_VERSION, depth: { min: 36, max: 67 },
    levels: archiveLevels(hard),
  },
};

export function chooseRounds(difficulty, previousRounds = []) {
  const seeds = DIFFICULTIES[difficulty].levels.map(([seed]) => seed);
  const fresh = seeds.filter(seed => !previousRounds.includes(seed));
  return shuffled(fresh.length >= ROUND_COUNT ? fresh : seeds, Math.random).slice(0, ROUND_COUNT);
}

export function isBattleLevel(difficulty, level) {
  if (!Object.hasOwn(DIFFICULTIES, difficulty) || !level) return false;
  const { min, max } = DIFFICULTIES[difficulty].depth;
  return typeof level.seed === 'string' && normalizeSeed(level.seed) === level.seed
    && Number.isInteger(level.par) && level.par >= min && level.par <= max;
}

export function battleLevel(difficulty, seed = DIFFICULTIES[difficulty].levels[0][0],
  par = DIFFICULTIES[difficulty].levels.find(([candidate]) => candidate === seed)?.[1]) {
  const { version, seconds } = DIFFICULTIES[difficulty];
  return { seed, version, par, seconds };
}
