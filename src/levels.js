import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './levels.css';
import { decodeArchive, downloadLevelArchive } from './levels/archive-format.js';
import { loadLevelRuns, saveLevelRuns } from './levels/collection.js';
import { loadGameSave, scoreRun } from './levels/run-score.js';
import { difficultyLabel, rankedDifficulty } from './puzzle/difficulty.js';
import { previewPuzzle } from './puzzle/index.js';
import { writeSpec } from './puzzle/spec.js';
import { BoardView } from './ui/board-view.js';
import { header } from './ui/shared.js';

const number = new Intl.NumberFormat();
const params = new URLSearchParams(location.search);
const openingCollection = params.get('collection');
const openingRun = params.get('run');

document.querySelector('#app').innerHTML = `
  ${header('levels')}
  <main class="levels-page">
    <section class="levels-hero">
      <div class="intro">
        <h1>Levels</h1>
        <p>Play ranked puzzles with verified shortest solutions.</p>
      </div>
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
          <p id="archive-status" role="status"></p>
        </div>
        <div id="rank-items" class="rank-items"></div>
      </div>
      <div id="level-preview" class="level-preview" hidden>
        <div class="level-preview-heading">
          <div><p class="difficulty-text" id="level-tier"></p><h2 id="level-title"></h2><p id="level-detail"></p></div>
          <div class="level-actions">
            <button class="button" id="save-level" type="button">Save level</button>
            <a class="button primary" id="play-level" href="/">Play level</a>
          </div>
        </div>
        <div id="rank-board"></div>
      </div>
    </section>
  </main>
`;

const byId = id => document.getElementById(id);
const rankItems = byId('rank-items');
const runPicker = byId('saved-run');
const archiveInput = byId('archive-file');
const archiveStatus = byId('archive-status');
const shortDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
let runs = loadLevelRuns();
let activeRun = runs.find(run => run.id === openingRun)
  ?? runs.find(run => run.collection && run.collection === openingCollection)
  ?? runs.find(run => run.collection === 'normal-easy')
  ?? runs.find(run => run.batch.top.length) ?? runs[0];
let collection = activeRun?.batch ?? { complete: false, top: [] };
let selected = null;
let boardView;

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
  const tier = rankedDifficulty(level.depth);
  byId('level-preview').dataset.difficulty = tier;
  byId('level-tier').textContent = difficultyLabel(tier);
  byId('level-title').textContent = level.seed;
  byId('level-detail').textContent = `Par ${level.depth} with ${level.blocks} movable blocks and ${fill}% fill${levelRecord(level)}.`;
  byId('play-level').href = writeSpec(level);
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
      : 'No saved levels in this collection.';
    rankItems.replaceChildren(empty);
    return;
  }
  const cards = collection.top.map((level, index) => {
    const button = document.createElement('button');
    button.className = 'rank-card';
    button.type = 'button';
    button.dataset.level = writeSpec(level);
    button.dataset.difficulty = rankedDifficulty(level.depth);
    button.innerHTML = '<span class="rank-number"></span><span class="rank-info"><strong></strong><span></span></span>';
    button.querySelector('.rank-number').textContent = String(index + 1);
    button.querySelector('strong').textContent = level.seed;
    button.querySelector('.rank-info > span').textContent = `${difficultyLabel(button.dataset.difficulty)} · Par ${level.depth}${levelRecord(level)}`;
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
  renderRunPicker();
  renderRanked();
}

runPicker.addEventListener('change', () => {
  const run = runs.find(item => item.id === runPicker.value);
  if (run) showRun(run);
});
byId('export-runs').addEventListener('click', () => downloadLevelArchive(runs, 'Hyperslide3D-level-archive.json'));
byId('save-level').addEventListener('click', () => {
  if (!selected) return;
  const run = {
    id: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
    batch: { complete: true, top: [selected] },
  };
  downloadLevelArchive([run], `${selected.seed.replace(/[^a-z0-9_-]/gi, '-')}.json`);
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
renderRunPicker();
renderRanked();
