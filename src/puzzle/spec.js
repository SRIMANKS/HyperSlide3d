import { STARTER_SEED } from './classic.js';
import { orientations } from './generation-tools.js';

export const DEFAULT_SEED = 'BLOX-03';
export const SCRAMBLE_SEED = 'BLOX-02';
export const SLICE_VERSION = 5;
export const DEEP_SLICE_VERSION = 6;
export const SLICE_SEED = 'SLICE-01';
export const SHAPES = {
  mixed: 'Mixed shapes',
  compact: 'Compact blocks',
  long: 'Bars and slabs',
};
export const BLOCK_VOLUMES = [1, 2, 3, 4, 6, 8, 9, 12, 16];
export const FACES = orientations.map(({ face }) => face);
export const LIMITS = {
  minCells: [1, 16],
  maxCells: [1, 16],
  fill: [35, 86],
  scramble: [6, 48],
};
export const DEFAULT_CONSTRAINTS = Object.freeze({
  minCells: 2,
  maxCells: 9,
  fill: 72,
  scramble: 28,
  shape: 'mixed',
  face: 'Any',
});

export const DEFAULT_SLICE_CONSTRAINTS = Object.freeze({
  ...DEFAULT_CONSTRAINTS, fill: 81, scramble: 44,
});
export const DEEP_FILL_RANGE = [35, 87];
export const DEEP_DEPTH_RANGE = [6, 128];
const DEFAULT_DEEP_CONSTRAINTS = Object.freeze({
  ...DEFAULT_SLICE_CONSTRAINTS, fill: 87, scramble: 128,
});

export function normalizeSliceConstraints(input = {}) {
  return normalizeConstraints({
    ...input,
    fill: input.fill ?? DEFAULT_SLICE_CONSTRAINTS.fill,
    scramble: input.scramble ?? DEFAULT_SLICE_CONSTRAINTS.scramble,
  });
}

export function normalizeDeepConstraints(input = {}) {
  return {
    ...normalizeSliceConstraints(input),
    fill: boundedInteger(input.fill, DEEP_FILL_RANGE, DEFAULT_DEEP_CONSTRAINTS.fill),
    scramble: boundedInteger(input.scramble, DEEP_DEPTH_RANGE, DEFAULT_DEEP_CONSTRAINTS.scramble),
  };
}

function boundedInteger(value, range, fallback) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return fallback;
  return Math.max(range[0], Math.min(range[1], Math.round(Number(value))));
}

function nearestVolume(value) {
  return BLOCK_VOLUMES.reduce((closest, current) =>
    Math.abs(current - value) < Math.abs(closest - value) ? current : closest);
}

export function normalizeConstraints(input = {}) {
  const first = nearestVolume(boundedInteger(input.minCells, LIMITS.minCells, DEFAULT_CONSTRAINTS.minCells));
  const second = nearestVolume(boundedInteger(input.maxCells, LIMITS.maxCells, DEFAULT_CONSTRAINTS.maxCells));
  return {
    minCells: Math.min(first, second),
    maxCells: Math.max(first, second),
    fill: boundedInteger(input.fill, LIMITS.fill, DEFAULT_CONSTRAINTS.fill),
    scramble: boundedInteger(input.scramble, LIMITS.scramble, DEFAULT_CONSTRAINTS.scramble),
    shape: Object.hasOwn(SHAPES, input.shape) ? input.shape : DEFAULT_CONSTRAINTS.shape,
    face: FACES.includes(input.face) ? input.face : DEFAULT_CONSTRAINTS.face,
  };
}

export function normalizeSeed(value, fallback = DEFAULT_SEED) {
  return typeof value === 'string' ? value.trim().slice(0, 40) || fallback : fallback;
}

export function newSeed() {
  const digits = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
  return `BLOX-${digits.padStart(7, '0')}`;
}

export function normalizeChamberConstraints(input = {}) {
  const { minCells, maxCells, fill, shape, face } = normalizeConstraints(input);
  const zones = Number(input.zones);
  return { minCells, maxCells, fill, shape, face, zones: zones === 2 || zones === 3 ? zones : 0 };
}

export function readSpec(params, { classicLinks = false } = {}) {
  const classic = classicLinks && params.has('seed') && !params.has('v')
    && !Object.keys(DEFAULT_CONSTRAINTS).some(key => params.has(key)) && !params.has('zones');
  const requested = Number(params.get('v'));
  const version = classic ? 1 : requested === 2 || requested === DEEP_SLICE_VERSION ? requested : SLICE_VERSION;
  const input = Object.fromEntries(params);
  return {
    version,
    seed: normalizeSeed(params.get('seed'), classic ? STARTER_SEED : version === 2 ? SCRAMBLE_SEED : SLICE_SEED),
    constraints: normalizeSpecConstraints(version, input),
  };
}

function normalizeSpecConstraints(version, input) {
  if (version === DEEP_SLICE_VERSION) return normalizeDeepConstraints(input);
  if (version === SLICE_VERSION) return normalizeSliceConstraints(input);
  return normalizeConstraints(input);
}

export function specDefaults(version) {
  if (version === DEEP_SLICE_VERSION) return DEFAULT_DEEP_CONSTRAINTS;
  if (version === SLICE_VERSION) return DEFAULT_SLICE_CONSTRAINTS;
  return DEFAULT_CONSTRAINTS;
}

export function writeSpec({ version, seed, constraints }, path = '/') {
  const params = new URLSearchParams({ seed });
  if (version !== 1) {
    const current = version === 2 || version === DEEP_SLICE_VERSION ? version : SLICE_VERSION;
    const defaults = specDefaults(current);
    const normalized = normalizeSpecConstraints(current, constraints);
    params.set('v', String(current));
    for (const [key, value] of Object.entries(normalized)) {
      if (value !== defaults[key]) params.set(key, value);
    }
  }
  return `${path}?${params}`;
}
