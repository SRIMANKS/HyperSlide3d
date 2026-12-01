import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './levels.css';
import { savePreferences, subscribePreferences } from './preferences.js';
import { decodeArchive, encodeArchive } from './levels/archive-format.js';
import { loadLevelRuns, saveLevelCollection, saveLevelRuns } from './levels/collection.js';
import { loadGameSave, scoreRun } from './levels/run-score.js';
import { previewPuzzle } from './puzzle/index.js';
import { DEEP_SEARCH, SLICE_SEARCH } from './puzzle/slices/policy.js';
import { DEEP_SLICE_VERSION, SLICE_VERSION, readSpec, writeSpec } from './puzzle/spec.js';
import { BoardView } from './ui/board-view.js';
import { header } from './ui/shared.js';

const number = new Intl.NumberFormat();
const params = new URLSearchParams(location.search);
const deep = params.get('v') !== String(SLICE_VERSION);
const openingCollection = params.get('collection');
const lowerFill = openingCollection === 'medium-75';
if (lowerFill && !params.has('fill')) params.set('fill', '75');
if (deep) params.set('v', String(DEEP_SLICE_VERSION));
const { version, constraints } = readSpec(params);
const search = deep && (openingCollection === 'medium' || lowerFill) ? { ...DEEP_SEARCH, depthRange: { min: 20, max: 35 } }
  : deep ? DEEP_SEARCH : SLICE_SEARCH;
const rangeLabel = search.depthRange.max == null ? `${search.depthRange.min}+` : `${search.depthRange.min}–${search.depthRange.max}`;
const fillLabel = lowerFill ? ` at ${constraints.fill}% target fill` : '';
const batchMinutes = search.durationMs / 60_000;
const solveSeconds = search.maxSolveMs / 1_000;

document.querySelector('#app').innerHTML = `
  ${header('levels')}
  <main class="levels-page">
    <section class="levels-hero">
      <div class="intro">
        <h1>Levels</h1>
        <p>Play ranked puzzles with verified shortest solutions.</p>
      </div>
      <section class="batch-card" aria-labelledby="batch-heading">
        <div class="batch-heading">
          <div><h2 id="batch-heading">Seed search</h2><p>Target ${rangeLabel} moves${fillLabel} with up to ${solveSeconds}s per solve.</p></div>
          <button class="button primary" type="button" id="start-batch">Run ${batchMinutes}-minute search</button>
          <button class="button" type="button" id="stop-batch" hidden>Stop search</button>
        </div>
        <div class="batch-progress">
          <progress id="batch-progress" max="${search.durationMs}" value="0" aria-label="Search progress"></progress>
          <span class="batch-time" id="batch-time" aria-hidden="true"></span>
        </div>
        <div class="batch-counts" aria-label="Seed search counts">
          <div><span>Generated</span><strong id="batch-generated">0</strong></div>
          <div><span>Solved</span><strong id="batch-solved">0</strong></div>
          <div><span>Eligible</span><strong id="batch-eligible">0</strong></div>
          <div><span>Skipped before solving</span><strong id="batch-skipped">0</strong></div>
        </div>
        <p class="batch-status" id="batch-status" role="status"></p>
      </section>
    </section>

    <section class="ranked-levels" aria-label="Ranked levels">
      <div class="rank-list">
        <div class="rank-heading"><h2>Rankings</h2><p>Ranked by shortest solution length and the number of available moves along that solution.</p></div>
        <div class="saved-library">
          <label for="saved-run">Saved ranking</label>
          <select id="saved-run"></select>
          <div class="archive-actions">
            <button class="button" id="export-runs" type="button">Export archive</button>
            <button class="button" id="import-runs" type="button">Import archive</button>
            <input id="archive-file" type="file" accept=".json,application/json" hidden>
          </div>
          <label class="archive-toggle"><input id="download-runs" type="checkbox" checked> Download each completed ranking</label>
          <p id="archive-status" role="status"></p>
        </div>
        <div id="rank-items" class="rank-items"></div>
      </div>
      <div id="level-preview" class="level-preview" hidden>
        <div class="level-preview-heading">
          <div><h2 id="level-title"></h2><p id="level-detail"></p></div>
          <div class="level-actions">
            <button class="button" id="save-level" type="button">Save level</button>
            <a class="button" id="inspect-level" href="/lab/">Open in lab</a>
            <a class="button primary" id="play-level" href="/">Play level</a>
          </div>
        </div>
        <div id="rank-board"></div>
      </div>
    </section>
  </main>
`;

const byId = id => document.getElementById(id);
const startButton = byId('start-batch');
const stopButton = byId('stop-batch');
const progress = byId('batch-progress');
const batchStatus = byId('batch-status');
const rankItems = byId('rank-items');
const runPicker = byId('saved-run');
const archiveInput = byId('archive-file');
const archiveStatus = byId('archive-status');
const downloadRuns = byId('download-runs');
subscribePreferences(({ downloadRankings }) => { downloadRuns.checked = downloadRankings; });
downloadRuns.addEventListener('change', () => {
  savePreferences({ downloadRankings: downloadRuns.checked });
});
const shortDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
let runs = loadLevelRuns();
let activeRun = runs.find(run => run.collection && run.collection === openingCollection)
  ?? runs.find(run => run.batch.top[0]?.version === version)
  ?? runs.find(run => run.batch.top.length) ?? runs[0];
let collection = activeRun?.batch ?? { complete: false, top: [] };
let snapshot = collection;
let selected = null;
let boardView;
let worker;
let clock;
let startedAt;

function formatTime(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function renderClock() {
  const duration = snapshot?.durationMs ?? search.durationMs;
  const elapsed = worker ? performance.now() - startedAt : snapshot?.elapsedMs ?? 0;
  progress.max = duration;
  progress.value = Math.min(duration, elapsed);
  byId('batch-time').textContent = `${formatTime(progress.value)} / ${formatTime(duration)}`;
}

function renderSummary() {
  for (const field of ['generated', 'solved', 'eligible']) {
    byId(`batch-${field}`).textContent = number.format(snapshot?.[field] ?? 0);
  }
  const skipped = snapshot?.attempted == null ? snapshot?.rejected?.preflight ?? 0
    : snapshot.generated - snapshot.attempted;
  byId('batch-skipped').textContent = number.format(skipped);
  renderClock();
}

function levelRecord(level) {
  const best = loadGameSave(writeSpec(level)).bestMoves;
  return best ? `. Best ${scoreRun(level.depth, best)}/100` : '';
}

function selectLevel(level) {
  selected = level;
  const { board, stats } = previewPuzzle(level);
  const fill = Math.round(100 * stats.occupiedCells / stats.totalCells);
  for (const button of rankItems.querySelectorAll('button')) {
    const active = button.dataset.level === writeSpec(level);
    button.setAttribute('aria-pressed', String(active));
  }
  byId('level-preview').hidden = false;
  byId('level-title').textContent = level.seed;
  byId('level-detail').textContent = `Par ${level.depth} with ${level.blocks} movable blocks and ${fill}% fill${levelRecord(level)}.`;
  byId('play-level').href = writeSpec(level);
  byId('inspect-level').href = writeSpec(level, '/lab/');
  boardView ??= new BoardView(byId('rank-board'), { previewOnly: true });
  boardView.setBoard(board);
}

function renderRanked() {
  if (!collection.top.length) {
    selected = null;
    byId('level-preview').hidden = true;
    const empty = document.createElement('p');
    empty.className = 'rank-empty';
    empty.textContent = collection.complete
      ? 'This run found zero verified levels in the target range.'
      : 'Run a seed search to fill the rankings.';
    rankItems.replaceChildren(empty);
    return;
  }
  const cards = collection.top.map((level, index) => {
    const button = document.createElement('button');
    button.className = 'rank-card';
    button.type = 'button';
    button.dataset.level = writeSpec(level);
    button.innerHTML = '<span class="rank-number"></span><span class="rank-info"><strong></strong><span></span></span>';
    button.querySelector('.rank-number').textContent = String(index + 1);
    button.querySelector('strong').textContent = level.seed;
    button.querySelector('.rank-info > span').textContent = `Par ${level.depth}, ${level.branching.toFixed(1)} alternatives per move${levelRecord(level)}.`;
    button.addEventListener('click', () => selectLevel(level));
    return button;
  });
  rankItems.replaceChildren(...cards);
  selectLevel(collection.top.find(level => selected && writeSpec(level) === writeSpec(selected)) ?? collection.top[0]);
}

function renderRunPicker() {
  runPicker.replaceChildren(...runs.map(run => {
    const title = run.title ?? run.batch.top[0]?.seed ?? 'No eligible levels';
    const when = run.savedAt ? shortDate.format(new Date(run.savedAt))
      : run.id === 'previous-ranking' ? 'Previous run' : 'Included';
    return new Option(`${title} (${when})`, run.id);
  }));
  if (activeRun) runPicker.value = activeRun.id;
  runPicker.disabled = runs.length === 0;
  byId('export-runs').disabled = runs.length === 0;
}

function showRun(run) {
  activeRun = run;
  collection = run.batch;
  if (!worker) {
    snapshot = collection;
    renderSummary();
  }
  renderRunPicker();
  renderRanked();
}

function downloadArchive(records, filename) {
  const file = new Blob([encodeArchive(records)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function filenamePart(value) {
  return value.replace(/[^a-z0-9_-]/gi, '-');
}

function endSearch() {
  worker?.terminate();
  worker = null;
  clearInterval(clock);
  startButton.hidden = false;
  stopButton.hidden = true;
  renderClock();
}

function startSearch() {
  if (worker) return;
  let next;
  try {
    next = new Worker(new URL('./levels/levels.worker.js', import.meta.url), { type: 'module' });
  } catch {
    batchStatus.textContent = 'Could not start the seed search.';
    return;
  }
  snapshot = null;
  worker = next;
  startedAt = performance.now();
  startButton.hidden = true;
  stopButton.hidden = false;
  stopButton.focus();
  batchStatus.textContent = 'Search running. Rankings update when it finishes.';
  renderSummary();
  clock = setInterval(renderClock, 300);
  const fail = () => {
    if (worker !== next) return;
    endSearch();
    batchStatus.textContent = 'The search stopped before it finished.';
  };
  next.addEventListener('error', fail);
  next.addEventListener('message', ({ data }) => {
    if (worker !== next) return;
    if (data.error) {
      fail();
      return;
    }
    snapshot = data;
    renderSummary();
    if (!data.complete) return;
    endSearch();
    const { run, temporary } = saveLevelCollection(data);
    runs = loadLevelRuns();
    showRun(run);
    if (downloadRuns.checked) {
      const name = filenamePart(run.batch.top[0]?.seed ?? 'Hyperslide3D');
      downloadArchive([run], `${name}-top-${run.batch.top.length}-${run.id.slice(0, 8)}.json`);
    }
    batchStatus.textContent = `Search complete. ${number.format(data.eligible)} eligible levels.`;
    archiveStatus.textContent = temporary
      ? 'Local storage is unavailable. Export a copy before closing this tab.'
      : 'Ranking saved in this browser.';
  });
  const session = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
  next.postMessage({ ...search, version, prefix: `${deep ? 'DEEP' : 'SLICE'}-${session}-`, constraints });
}

startButton.addEventListener('click', startSearch);
stopButton.addEventListener('click', () => {
  snapshot = { ...snapshot, elapsedMs: Math.min(search.durationMs, performance.now() - startedAt) };
  endSearch();
  batchStatus.textContent = 'Search stopped. The last completed rankings are still available.';
  startButton.focus();
});
runPicker.addEventListener('change', () => {
  const run = runs.find(item => item.id === runPicker.value);
  if (run) showRun(run);
});
byId('export-runs').addEventListener('click', () => downloadArchive(runs, 'Hyperslide3D-level-archive.json'));
byId('save-level').addEventListener('click', () => {
  if (!selected) return;
  const run = {
    id: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
    batch: { complete: true, top: [selected] },
  };
  downloadArchive([run], `${filenamePart(selected.seed)}.json`);
});
byId('import-runs').addEventListener('click', () => archiveInput.click());
archiveInput.addEventListener('change', async () => {
  const file = archiveInput.files[0];
  archiveInput.value = '';
  if (!file) return;
  try {
    const incoming = decodeArchive(await file.text());
    const { added, temporary } = saveLevelRuns(incoming);
    runs = loadLevelRuns();
    const imported = runs.find(run => run.id === incoming[0].id);
    if (imported) showRun(imported);
    archiveStatus.textContent = temporary
      ? 'Imported for this tab. Export a copy before closing it.'
      : added ? `Imported ${number.format(added)} ${added === 1 ? 'ranking' : 'rankings'}.`
        : 'These rankings were already saved.';
  } catch {
    archiveStatus.textContent = 'Choose a compatible Hyperslide3D level archive.';
  }
});
renderSummary();
renderRunPicker();
renderRanked();
batchStatus.textContent = collection.complete ? 'Last completed search.' : '';
