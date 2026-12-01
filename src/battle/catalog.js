import { shuffled } from '../puzzle/generation-tools.js';
import { DEEP_SLICE_VERSION, SLICE_VERSION } from '../puzzle/spec.js';

export const ROUND_COUNT = 4;

export const DIFFICULTIES = {
  easy: {
    label: 'Easy', seconds: 120, version: SLICE_VERSION, range: '5–8 moves',
    levels: [[2, 7], [3, 6], [6, 6], [9, 7], [15, 8], [20, 8], [32, 5], [35, 5]],
  },
  medium: {
    label: 'Medium', seconds: 240, version: SLICE_VERSION, range: '11–14 moves',
    levels: [[9, 11], [71, 14], [87, 11], [137, 11], [168, 12], [296, 14], [439, 13], [444, 12]],
  },
  hard: {
    label: 'Hard', seconds: 420, version: DEEP_SLICE_VERSION, range: '23–31 moves',
    levels: [[10, 27], [26, 23], [50, 26], [80, 27], [111, 31], [121, 24], [161, 23], [209, 24]],
  },
};

export function chooseRounds(difficulty, previousRounds = []) {
  const ids = DIFFICULTIES[difficulty].levels.map(([id]) => id);
  const fresh = ids.filter(id => !previousRounds.includes(id));
  return shuffled(fresh.length >= ROUND_COUNT ? fresh : ids, Math.random).slice(0, ROUND_COUNT);
}

export function validRounds(difficulty, rounds) {
  return Object.hasOwn(DIFFICULTIES, difficulty) && Array.isArray(rounds)
    && rounds.length === ROUND_COUNT && new Set(rounds).size === ROUND_COUNT
    && rounds.every(id => DIFFICULTIES[difficulty].levels.some(([candidate]) => candidate === id));
}

export function battleLevel(difficulty, id = DIFFICULTIES[difficulty].levels[0][0]) {
  const { version, seconds, levels } = DIFFICULTIES[difficulty];
  const [, par] = levels.find(([candidate]) => candidate === id);
  return { seed: `BATTLE-${difficulty.toUpperCase()}-${id}`, version, par, seconds };
}
