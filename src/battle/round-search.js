import { newSeed, DEEP_SLICE_VERSION } from '../puzzle/spec.js';
import { generateDeepLayout } from '../puzzle/slices/deep-generator.js';
import { generateSlicedLayout } from '../puzzle/slices/generator.js';
import { evaluateSlice } from '../puzzle/slices/ranking.js';
import { battleLevel, DIFFICULTIES } from './catalog.js';

export const BATTLE_SEARCH_MS = 2_600;

export function searchBattleRound(difficulty, excludedSeeds, { maxMs = BATTLE_SEARCH_MS, seed = newSeed } = {}) {
  const { version, depth } = DIFFICULTIES[difficulty];
  const deep = version === DEEP_SLICE_VERSION;
  const generate = deep ? generateDeepLayout : generateSlicedLayout;
  const excluded = new Set(excludedSeeds);
  const deadline = performance.now() + maxMs;
  while (performance.now() < deadline) {
    const candidate = seed();
    if (excluded.has(candidate)) continue;
    excluded.add(candidate);
    const layout = generate(candidate);
    if (!layout.preflight?.passed || (deep && (layout.depth < depth.min || layout.depth > depth.max))) continue;
    const remaining = Math.floor(deadline - performance.now());
    if (remaining < 1) break;
    const checked = evaluateSlice(layout, { maxMs: remaining, depthRange: depth });
    if (checked.accepted) return battleLevel(difficulty, candidate, checked.depth);
  }
  return null;
}
