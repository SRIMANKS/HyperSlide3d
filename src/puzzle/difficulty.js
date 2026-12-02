import { DEEP_SLICE_VERSION, specDefaults } from './spec.js';

export const DIFFICULTIES = {
  easy: { label: 'Easy', depth: { min: 10, max: 15 }, seconds: 120 },
  medium: { label: 'Medium', depth: { min: 20, max: 20 }, seconds: 240 },
  hard: { label: 'Hard', depth: { min: 30, max: 30 }, seconds: 420 },
};

const difficultyKey = 'blox-play-difficulty-v1';

export function preferredDifficulty(value) {
  if (Object.hasOwn(DIFFICULTIES, value)) return value;
  try {
    const remembered = localStorage.getItem(difficultyKey);
    if (Object.hasOwn(DIFFICULTIES, remembered)) return remembered;
  } catch {
    // The difficulty picker works when storage is unavailable.
  }
  return 'easy';
}

export function rememberDifficulty(value) {
  try { localStorage.setItem(difficultyKey, value); } catch {
    // The current selection still applies when storage is unavailable.
  }
}

export function depthLabel({ min, max }) {
  return min === max ? `${max} moves` : `${min}–${max} moves`;
}

export function rankedDifficulty(depth) {
  if (depth == null) return '';
  if (depth <= DIFFICULTIES.easy.depth.max) return 'easy';
  if (depth < DIFFICULTIES.hard.depth.max) return 'medium';
  return depth === DIFFICULTIES.hard.depth.max ? 'hard' : 'very-hard';
}

export function difficultyLabel(tier) {
  return tier === 'very-hard' ? 'Very Hard' : DIFFICULTIES[tier]?.label ?? '';
}

export function normalPuzzle(difficulty, seed) {
  return {
    seed,
    version: DEEP_SLICE_VERSION,
    constraints: { ...specDefaults(DEEP_SLICE_VERSION), scramble: DIFFICULTIES[difficulty].depth.max },
  };
}
