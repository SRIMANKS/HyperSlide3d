import { generateClassicPuzzle } from './classic.js';
import { generateLayout } from './generator.js';
import { generateSlicedLayout } from './slices/generator.js';

export function previewPuzzle(spec) {
  return spec.version === 1 || spec.version === 2
    ? generateLayout(spec.seed, spec.constraints)
    : generateSlicedLayout(spec.seed, spec.constraints);
}

export function buildPuzzle(spec) {
  return spec.version === 1 ? generateClassicPuzzle(spec.seed) : previewPuzzle(spec).board;
}
