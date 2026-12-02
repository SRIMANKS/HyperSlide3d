import './lab-search.css';
import { downloadLevelArchive } from './archive-format.js';
import { saveLevelCollection } from './collection.js';
import { subscribePreferences } from '../preferences.js';
import { DEEP_SEARCH, SLICE_SEARCH } from '../puzzle/slices/policy.js';
import { DEEP_SLICE_VERSION, SLICE_VERSION } from '../puzzle/spec.js';
import { loadingMark } from '../ui/shared.js';

export const levelSearchMarkup = `
  <details class="lab-disclosure">
    <summary>Generate a level collection</summary>
    <section class="batch-card" aria-label="Seed search">
      <div class="batch-heading">
        <div><h2>Seed search</h2><p>Deep slices can search for puzzles beyond 30 moves.</p></div>
        <button class="button primary" type="button" id="start-batch">Start search</button>
        <button class="button" type="button" id="stop-batch" hidden>Stop search</button>
      </div>
      <div class="batch-progress">
        <progress id="batch-progress" value="0" aria-label="Search progress"></progress>
        <span class="batch-time" id="batch-time" aria-hidden="true"></span>
      </div>
      <div class="batch-counts" aria-label="Seed search counts">
        ${[['generated', 'Generated'], ['solved', 'Solved'], ['eligible', 'Eligible'], ['skipped', 'Skipped before solving']]
          .map(([key, label]) => `<div><span>${label}</span><strong id="batch-${key}">0</strong></div>`).join('')}
      </div>
      <div class="batch-feedback">
        ${loadingMark('batch-loader')}
        <p class="batch-status" id="batch-status" role="status"></p>
      </div>
      <a id="batch-results" class="button" href="/levels/" hidden>View saved levels</a>
    </section>
  </details>
`;

export function bindLevelSearch(readSpec) {
  const byId = id => document.getElementById(id);
  const start = byId('start-batch');
  const stop = byId('stop-batch');
  const status = byId('batch-status');
  const progress = byId('batch-progress');
  const number = new Intl.NumberFormat();
  let download;
  let worker;
  let clock;
  let began;
  subscribePreferences(preferences => { download = preferences.downloadRankings; });

  const formatTime = ms => {
    const seconds = Math.floor(ms / 1_000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };
  function updateTime(elapsed) {
    progress.value = Math.min(progress.max, elapsed);
    byId('batch-time').textContent = `${formatTime(progress.value)} / ${formatTime(progress.max)}`;
  }
  function updateCounts(counts) {
    const skipped = counts.attempted == null ? counts.rejected?.preflight ?? 0 : counts.generated - counts.attempted;
    for (const [key, value] of Object.entries({ ...counts, skipped })) {
      if (['generated', 'solved', 'eligible', 'skipped'].includes(key)) byId(`batch-${key}`).textContent = number.format(value);
    }
  }
  function end(message) {
    const focusStart = document.activeElement === stop;
    worker?.terminate();
    worker = null;
    clearInterval(clock);
    start.hidden = false;
    stop.hidden = true;
    byId('batch-loader').hidden = true;
    status.textContent = message;
    if (focusStart) start.focus();
  }
  start.addEventListener('click', () => {
    if (worker) return;
    const { version, constraints } = readSpec();
    if (![DEEP_SLICE_VERSION, SLICE_VERSION].includes(version)) {
      status.textContent = 'Choose Deep slices or Standard slices before starting a search.';
      return;
    }
    const deep = version === DEEP_SLICE_VERSION;
    const search = deep ? { ...DEEP_SEARCH, depthRange: { min: 31, max: null } } : SLICE_SEARCH;
    if (deep && constraints.scramble < search.depthRange.min) {
      status.textContent = 'Set Maximum solution length to at least 31 for a Very Hard search.';
      return;
    }
    let next;
    try {
      next = new Worker(new URL('./levels.worker.js', import.meta.url), { type: 'module' });
    } catch {
      status.textContent = 'Could not start the seed search.';
      return;
    }
    worker = next;
    start.hidden = true;
    stop.hidden = false;
    stop.focus();
    progress.max = search.durationMs;
    byId('batch-loader').hidden = false;
    byId('batch-results').hidden = true;
    began = performance.now();
    updateTime(0);
    updateCounts({ generated: 0, solved: 0, eligible: 0 });
    status.textContent = deep ? 'Searching for Very Hard puzzles (31+ moves)…' : 'Searching for verified puzzles…';
    clock = setInterval(() => updateTime(performance.now() - began), 300);
    const fail = () => { if (worker === next) end('The seed search stopped before it finished.'); };
    next.addEventListener('error', fail);
    next.addEventListener('message', ({ data }) => {
      if (worker !== next) return;
      if (data.error) { fail(); return; }
      updateCounts(data);
      if (!data.complete) return;
      updateTime(data.elapsedMs);
      const { run, temporary } = saveLevelCollection(data);
      const results = byId('batch-results');
      results.href = `/levels/?run=${run.id}`;
      results.hidden = temporary > 0;
      if (download || temporary) downloadLevelArchive([run], `Hyperslide3D-${run.id.slice(0, 8)}.json`);
      end(`${number.format(data.eligible)} eligible puzzles. ${temporary ? 'Archive downloaded.' : 'Collection saved in Levels.'}`);
    });
    const id = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
    next.postMessage({ ...search, version, constraints, prefix: `${deep ? 'DEEP' : 'SLICE'}-${id}-` });
  });
  stop.addEventListener('click', () => end('Search stopped.'));
}
