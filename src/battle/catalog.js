import { DIFFICULTIES as tiers, normalPuzzle } from '../puzzle/difficulty.js';
import { shuffled } from '../puzzle/generation-tools.js';
import { normalizeSeed } from '../puzzle/spec.js';
import presets from '../levels/normal-collection.json' with { type: 'json' };

export const ROUND_COUNT = 4;

export const DIFFICULTIES = Object.fromEntries(Object.entries(tiers).map(([difficulty, tier]) => [
  difficulty, { ...tier, levels: presets[difficulty].map(({ seed, depth }) => [seed, depth]) },
]));

export function chooseRounds(difficulty, previousRounds = []) {
  const seeds = DIFFICULTIES[difficulty].levels.map(([seed]) => seed);
  const fresh = seeds.filter(seed => !previousRounds.includes(seed));
  const reused = seeds.filter(seed => previousRounds.includes(seed))
    .sort((a, b) => previousRounds.lastIndexOf(a) - previousRounds.lastIndexOf(b));
  return [...shuffled(fresh, Math.random), ...reused].slice(0, ROUND_COUNT);
}

export function isBattleLevel(difficulty, level) {
  if (!Object.hasOwn(DIFFICULTIES, difficulty) || !level) return false;
  const { min, max } = DIFFICULTIES[difficulty].depth;
  return typeof level.seed === 'string' && normalizeSeed(level.seed) === level.seed
    && Number.isInteger(level.par) && level.par >= min && level.par <= max;
}

export function battleLevel(difficulty, seed = DIFFICULTIES[difficulty].levels[0][0],
  par = DIFFICULTIES[difficulty].levels.find(([candidate]) => candidate === seed)?.[1]) {
  return { ...normalPuzzle(difficulty, seed), par, seconds: DIFFICULTIES[difficulty].seconds };
}
