import { DIFFICULTIES, normalPuzzle } from './difficulty.js';
import { newSeed } from './spec.js';
import { generateDeepLayout } from './slices/deep-generator.js';

export const QUICK_SEARCH_MS = 10_000;

export function searchQuickPuzzle(difficulty, { excludedSeeds = [], maxMs = QUICK_SEARCH_MS, seed = newSeed } = {}) {
  const { min, max } = DIFFICULTIES[difficulty].depth;
  const excluded = new Set(excludedSeeds);
  const deadline = performance.now() + maxMs;
  while (performance.now() < deadline) {
    const candidate = seed();
    if (typeof candidate !== 'string') return null;
    if (excluded.has(candidate)) continue;
    excluded.add(candidate);
    const spec = normalPuzzle(difficulty, candidate);
    // The deep generator computes exact distances from all legal exit positions.
    const layout = generateDeepLayout(candidate, spec.constraints);
    if (layout.preflight?.passed && layout.depth >= min && layout.depth <= max) {
      return { ...spec, depth: layout.depth };
    }
  }
  return null;
}
