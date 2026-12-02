import { normalizeBattleProfile } from './battle/profile.js';
import { defaultPalette, palettes } from './palettes.js';
import { planes } from './ui/axes.js';

const storageKey = 'blox-preferences-v1';
const legacyDownloadKey = 'blox-download-rankings';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set();

export const boardBackgrounds = {
  graphite: 'Graphite',
  black: 'Black',
  paper: 'Paper',
  drafting: 'Drafting paper',
};
export const boardPatterns = {
  plain: 'Plain',
  dots: 'Dots',
  grid: 'Graph paper',
  ruled: 'Ruled',
  compass: 'Drafting compass',
};
export const appearancePresets = {
  standard: { name: 'Graphite', options: { palette: defaultPalette, boardBackground: 'graphite', boardPattern: 'dots' } },
  blueprint: { name: 'Blueprint', options: { palette: 'blueprint', boardBackground: 'drafting', boardPattern: 'compass' } },
};
export const exitGlows = {
  amber: 'Warm yellow',
  mint: 'Mint',
  ice: 'Ice blue',
  custom: 'Custom',
  off: 'Off',
};
const glowColors = { amber: '#ffcf56', mint: '#7eeaba', ice: '#8dccff' };
export const defaultPreferences = Object.freeze({
  ...normalizeBattleProfile(),
  appearance: 'standard',
  ...appearancePresets.standard.options,
  exitGlow: 'amber',
  glowColor: glowColors.amber,
  showGrid: true,
  xray: false,
  sound: false,
  reduceMotion: false,
  movePlane: 'Auto',
  downloadRankings: true,
});

function normalize(input) {
  const requestedPalette = input.palette ?? { blue: 'coast', teal: 'fern' }[input.accent];
  return Object.freeze({
    ...normalizeBattleProfile(input),
    appearance: Object.hasOwn(appearancePresets, input.appearance) ? input.appearance : defaultPreferences.appearance,
    palette: Object.hasOwn(palettes, requestedPalette) ? requestedPalette : defaultPalette,
    boardBackground: Object.hasOwn(boardBackgrounds, input.boardBackground)
      ? input.boardBackground : defaultPreferences.boardBackground,
    boardPattern: Object.hasOwn(boardPatterns, input.boardPattern) ? input.boardPattern : defaultPreferences.boardPattern,
    exitGlow: Object.hasOwn(exitGlows, input.exitGlow) ? input.exitGlow : defaultPreferences.exitGlow,
    glowColor: typeof input.glowColor === 'string' && /^#[0-9a-f]{6}$/i.test(input.glowColor)
      ? input.glowColor : defaultPreferences.glowColor,
    showGrid: typeof input.showGrid === 'boolean' ? input.showGrid : defaultPreferences.showGrid,
    xray: input.xray === true,
    sound: input.sound === true,
    reduceMotion: typeof input.reduceMotion === 'boolean' ? input.reduceMotion : defaultPreferences.reduceMotion,
    movePlane: Object.hasOwn(planes, input.movePlane) ? input.movePlane : defaultPreferences.movePlane,
    downloadRankings: typeof input.downloadRankings === 'boolean'
      ? input.downloadRankings : defaultPreferences.downloadRankings,
  });
}

function readPreferences() {
  let downloadRankings = defaultPreferences.downloadRankings;
  try {
    downloadRankings = localStorage.getItem(legacyDownloadKey) !== 'off';
    const stored = JSON.parse(localStorage.getItem(storageKey));
    return normalize({ downloadRankings, ...stored });
  } catch {
    return normalize({ downloadRankings });
  }
}

let preferences = readPreferences();

function resolveGlow({ exitGlow, glowColor }) {
  if (exitGlow === 'off') return null;
  return exitGlow === 'custom' ? glowColor : glowColors[exitGlow];
}

export function boardAppearance(preferences, palette) {
  const root = document.documentElement;
  return {
    palette, showGrid: preferences.showGrid, xray: preferences.xray,
    dark: preferences.boardBackground !== 'paper', reducedMotion: root.hasAttribute('data-reduced-motion'),
    blueprint: preferences.appearance === 'blueprint',
    exitGlow: resolveGlow(preferences),
  };
}

export function subscribePreferences(listener) {
  listeners.add(listener);
  listener(preferences, palettes[preferences.palette]);
}

export function savePreferences(patch) {
  preferences = normalize({ ...preferences, ...patch });
  let saved = false;
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
    saved = true;
  } catch {
    // Apply the changes for the current page when storage is unavailable.
  }
  applyPreferences();
  return saved;
}

function applyPreferences() {
  const root = document.documentElement;
  const palette = palettes[preferences.palette];
  root.dataset.appearance = preferences.appearance;
  root.dataset.boardBackground = preferences.boardBackground;
  root.dataset.boardPattern = preferences.boardPattern;
  root.style.setProperty('--exit-glow', resolveGlow(preferences) ?? '#c6c6c6');
  root.toggleAttribute('data-reduced-motion', reducedMotion.matches || preferences.reduceMotion);
  for (const listener of listeners) listener(preferences, palette);
}

reducedMotion.addEventListener('change', applyPreferences);
window.addEventListener('storage', ({ key }) => {
  if (key === storageKey || key === legacyDownloadKey || key === null) {
    preferences = readPreferences();
    applyPreferences();
  }
});
applyPreferences();
