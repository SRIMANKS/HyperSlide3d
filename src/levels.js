import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './levels.css';
import { savePreferences, subscribePreferences } from './preferences.js';
import { decodeArchive, encodeArchive } from './levels/archive-format.js';
import { loadLevelRuns, saveLevelCollection, saveLevelRuns } from './levels/collection.js';
import { loadGameSave, scoreRun } from './levels/run-score.js';
import { previewPuzzle } from './puzzle/index.js';
import { LEVEL_DEPTH_RANGE, LEVELS_BATCH_MS, SLICE_SOLVE_BUDGET } from './puzzle/slices/policy.js';
import { normalizeSliceConstraints, writeSpec } from './puzzle/spec.js';
import { BoardView } from './ui/board-view.js';
import { header } from './ui/shared.js';

const number = new Intl.NumberFormat();
const constraints = normalizeSliceConstraints(Object.fromEntries(new URLSearchParams(location.search)));
const rangeLabel = `${LEVEL_DEPTH_RANGE.min}–${LEVEL_DEPTH_RANGE.max}`;
const batchMinutes = LEVELS_BATCH_MS / 60_000;
const solveSeconds = SLICE_SOLVE_BUDGET.maxMs / 1_000;

document.querySelector('#app').innerHTML = `
  ${header('3D sliding puzzle', '<a class="button" href="/lab/">Generator lab</a><a class="button" href="/">Game</a>')}
  <main class="levels-page">
    <section class="levels-hero">
      <div class="intro">
        <h1>Levels<span>.</span></h1>
        <p>Play the three highest-ranked puzzles from a timed search of sliced layouts.</p>
      </div>
      <section class="batch-card" aria-labelledby="batch-heading">
        <div class="batch-heading">
          <div><h2 id="batch-heading">Seed search</h2><p>${rangeLabel} moves · ${solveSeconds}s per solve</p></div>
          <button class="button primary" type="button" id="start-batch">Run ${batchMinutes}-minute search</button>
          <button class="button" type="button" id="stop-batch" hidden>Stop search</button>
        </div>
        <div class="batch-progress">
          <progress id="batch-progress" max="${LEVELS_BATCH_MS}" value="0" aria-label="Search progress"></progress>
          <span class="batch-time" id="batch-time" aria-hidden="true"></span>
        </div>
        <div class="batch-counts" aria-label="Seed search counts">
          <div><span>Generated</span><strong id="batch-generated">0</strong></div>
          <div><span>Solved</span><strong id="batch-solved">0</strong></div>
          <div><span>Eligible</span><strong id="batch-eligible">0</strong></div>
          <div><span>Failed slice checks</span><strong id="batch-skipped">0</strong></div>
        </div>
        <p class="batch-status" id="batch-status" role="status"></p>
      </section>
    </section>

    <section class="ranked-levels" aria-label="Ranked levels">
      <div class="rank-list">
        <div class="rank-heading"><h2>Top three</h2><p>Ranked by shortest solution and average alternative move directions along that solution.</p></div>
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
let activeRun = runs.find(run => run.batch.top.length) ?? runs[0];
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
  const duration = snapshot?.durationMs ?? LEVELS_BATCH_MS;
  const elapsed = worker ? performance.now() - startedAt : snapshot?.elapsedMs ?? 0;
  progress.max = duration;
  progress.value = Math.min(duration, elapsed);
  byId('batch-time').textContent = `${formatTime(progress.value)} / ${formatTime(duration)}`;
}

function renderSummary() {
  for (const field of ['generated', 'solved', 'eligible']) {
    byId(`batch-${field}`).textContent = number.format(snapshot?.[field] ?? 0);
  }
  byId('batch-skipped').textContent = number.format(snapshot?.rejected?.preflight ?? 0);
  renderClock();
}

function levelRecord(level) {
  const best = loadGameSave(writeSpec(level)).bestMoves;
  return best ? ` · Best ${scoreRun(level.depth, best)}/100` : '';
}

function selectLevel(level) {
  selected = level;
  for (const button of rankItems.querySelectorAll('button')) {
    const active = button.dataset.level === writeSpec(level);
    button.setAttribute('aria-pressed', String(active));
  }
  byId('level-preview').hidden = false;
  byId('level-title').textContent = level.seed;
  byId('level-detail').textContent = `${level.depth} moves · ${level.blocks} movable blocks${levelRecord(level)}`;
  byId('play-level').href = writeSpec(level);
  byId('inspect-level').href = writeSpec(level, '/lab/');
  boardView ??= new BoardView(byId('rank-board'), { previewOnly: true });
  boardView.setBoard(previewPuzzle(level).board);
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
    button.querySelector('.rank-info > span').textContent = `${level.depth} moves · ${level.branching.toFixed(1)} alternatives per move${levelRecord(level)}`;
    button.addEventListener('click', () => selectLevel(level));
    return button;
  });
  rankItems.replaceChildren(...cards);
  selectLevel(collection.top.find(level => selected && writeSpec(level) === writeSpec(selected)) ?? collection.top[0]);
}

function renderRunPicker() {
  runPicker.replaceChildren(...runs.map(run => {
    const title = run.batch.top[0]?.seed ?? 'No eligible levels';
    const when = run.savedAt ? shortDate.format(new Date(run.savedAt)) : run.id === 'built-in-clear' ? 'Included' : 'Previous run';
    return new Option(`${title} · ${when}`, run.id);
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
      const name = filenamePart(run.batch.top[0]?.seed ?? 'BLOX');
      downloadArchive([run], `${name}-top-three-${run.id.slice(0, 8)}.json`);
    }
    batchStatus.textContent = `Search complete. ${number.format(data.eligible)} eligible levels.`;
    archiveStatus.textContent = temporary
      ? 'Local storage is unavailable. Export a copy before closing this tab.'
      : 'Ranking saved in this browser.';
  });
  const session = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
  next.postMessage({ prefix: `SLICE-${session}-`, constraints });
}

startButton.addEventListener('click', startSearch);
stopButton.addEventListener('click', () => {
  snapshot = { ...snapshot, elapsedMs: Math.min(LEVELS_BATCH_MS, performance.now() - startedAt) };
  endSearch();
  batchStatus.textContent = 'Search stopped. The last completed rankings are still available.';
  startButton.focus();
});
runPicker.addEventListener('change', () => {
  const run = runs.find(item => item.id === runPicker.value);
  if (run) showRun(run);
});
byId('export-runs').addEventListener('click', () => downloadArchive(runs, 'BLOX-level-archive.json'));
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
    archiveStatus.textContent = 'This file is not a compatible BLOX level archive.';
  }
});
renderSummary();
renderRunPicker();
renderRanked();
batchStatus.textContent = collection.complete ? 'Last completed search.' : '';
