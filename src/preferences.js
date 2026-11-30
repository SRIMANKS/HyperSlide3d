import { defaultPalette, palettes } from './palettes.js';
import { planes } from './ui/axes.js';

const storageKey = 'blox-preferences-v1';
const legacyDownloadKey = 'blox-download-rankings';
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set();

export const themes = ['system', 'light', 'dark'];
export const defaultPreferences = Object.freeze({
  theme: 'system',
  palette: defaultPalette,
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
    theme: themes.includes(input.theme) ? input.theme : defaultPreferences.theme,
    palette: Object.hasOwn(palettes, requestedPalette) ? requestedPalette : defaultPalette,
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
  const dark = preferences.theme === 'dark' || (preferences.theme === 'system' && darkMode.matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  const palette = palettes[preferences.palette];
  root.dataset.palette = preferences.palette;
  const colors = dark ? palette.dark : palette.light;
  for (const [role, color] of Object.entries(colors)) root.style.setProperty(`--${role}`, color);
  root.style.setProperty('--palette-detail', palette.swatches[1]);
  root.style.setProperty('--palette-grid', palette.grid);
  root.style.setProperty('--exit-color', palette.exit[0]);
  root.style.setProperty('--exit-glow', palette.exit[1]);
  root.toggleAttribute('data-reduced-motion', reducedMotion.matches || preferences.reduceMotion);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.page);
  for (const listener of listeners) listener(preferences, palette);
}

darkMode.addEventListener('change', applyPreferences);
reducedMotion.addEventListener('change', applyPreferences);
window.addEventListener('storage', ({ key }) => {
  if (key === storageKey || key === legacyDownloadKey || key === null) {
    preferences = readPreferences();
    applyPreferences();
  }
});
applyPreferences();
