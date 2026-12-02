import { DEEP_SLICE_VERSION, normalizeSeed, readSpec, SLICE_VERSION, writeSpec } from './spec.js';

export function writePuzzleLink(spec) {
  return writeSpec(spec, '/puzzle/');
}

export function readPuzzleLink(params) {
  const seed = params.get('seed');
  const version = params.get('v');
  if (!seed || normalizeSeed(seed) !== seed || !['2', String(SLICE_VERSION), String(DEEP_SLICE_VERSION)].includes(version)) return null;
  return readSpec(params);
}
