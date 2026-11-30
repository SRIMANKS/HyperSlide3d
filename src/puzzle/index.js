import { generateClassicPuzzle } from './classic.js';
import { generateLayout } from './generator.js';
import { generateSlicedLayout } from './slices/generator.js';
import { generateDeepLayout } from './slices/deep-generator.js';
import { DEEP_SLICE_VERSION } from './spec.js';

export function previewPuzzle(spec) {
  if (spec.version === DEEP_SLICE_VERSION) {
    const layout = generateDeepLayout(spec.seed, spec.constraints);
    if (layout.board) return layout;
    const preview = generateSlicedLayout(spec.seed, spec.constraints);
    return { ...preview, preflight: { passed: false, issues: [layout.reason] } };
  }
  return spec.version === 1 || spec.version === 2
    ? generateLayout(spec.seed, spec.constraints)
    : generateSlicedLayout(spec.seed, spec.constraints);
}

export function buildPuzzle(spec) {
  return spec.version === 1 ? generateClassicPuzzle(spec.seed) : previewPuzzle(spec).board;
}
