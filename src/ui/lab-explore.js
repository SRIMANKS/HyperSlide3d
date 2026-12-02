import '../lab-explore.css';
import { downloadLevelArchive } from '../levels/archive-format.js';
import { saveLevelCollection } from '../levels/collection.js';
import { subscribePreferences } from '../preferences.js';
import { previewPuzzle } from '../puzzle/index.js';
import { rankLevels } from '../puzzle/slices/ranking.js';
import { MAX_RANKED_LEVELS } from '../puzzle/slices/policy.js';
import { DEEP_SLICE_VERSION, newSeed, SLICE_VERSION } from '../puzzle/spec.js';
import { writePuzzleLink } from '../puzzle/share-link.js';
import { BoardView } from './board-view.js';
import { copyPuzzleLink } from './copy-puzzle-link.js';
import { icon } from './icons.js';
import { loadingMark } from './shared.js';

const PAGE_SIZE = 10;

export const exploreFields = `
  <fieldset class="explore-filters" id="explore-filters" hidden>
    <legend>Shortest solution</legend>
    <div class="lab-field-row">
      <label>Minimum moves <input id="explore-min" type="number" min="1" step="1" placeholder="Any"></label>
      <label>Maximum moves <input id="explore-max" type="number" min="1" step="1" placeholder="Any"></label>
    </div>
  </fieldset>
`;

export const exploreMarkup = `
  <section class="lab-results explore-results" id="lab-explore" aria-labelledby="explore-title" hidden>
    <header class="explore-heading">
      <div>
        <h2 id="explore-title">Candidates</h2>
        <p id="explore-progress">0 candidates · 0 seeds tested</p>
      </div>
      <div class="explore-save">
        <button class="button primary" type="submit" form="lab-form" id="explore-start">${icon('play')} Start exploring</button>
        <button class="button" type="button" id="explore-stop" hidden>${icon('stop')} Stop search</button>
        <button class="button" type="button" id="explore-save" hidden>Save this run to Levels</button>
        <a class="button" id="explore-levels" hidden>Open Levels</a>
      </div>
    </header>
    <div class="explore-feedback">
      ${loadingMark('explore-loader')}
      <p id="explore-status" role="status">Set the constraints and start exploring.</p>
    </div>
    <div class="explore-content" id="explore-content" hidden>
      <div class="explore-gallery">
        <ul class="explore-list" id="explore-list" aria-label="Candidate puzzles"></ul>
        <div class="explore-pages" id="explore-pages" hidden>
          <button class="button" type="button" id="explore-newer">Newer</button>
          <span id="explore-page"></span>
          <button class="button" type="button" id="explore-older">Older</button>
        </div>
      </div>
      <div class="explore-preview">
        <div class="explore-preview-heading">
          <div><h3 id="explore-seed"></h3><p id="explore-detail"></p></div>
          <div class="explore-preview-actions">
            <a class="button" id="explore-play" target="_blank" rel="noopener">${icon('play')} Play puzzle</a>
            <button class="button primary" type="button" id="explore-copy">Copy puzzle link</button>
          </div>
        </div>
        <p class="field-hint" id="explore-share-status" role="status"></p>
        <input class="puzzle-share-url" id="explore-share-url" type="text" aria-label="Puzzle link" readonly hidden>
        <div id="explore-board"></div>
      </div>
    </div>
  </section>
`;

export function bindExplore(readSpec) {
  const byId = id => document.getElementById(id);
  const start = byId('explore-start');
  const stop = byId('explore-stop');
  const save = byId('explore-save');
  const status = byId('explore-status');
  const list = byId('explore-list');
  const play = byId('explore-play');
  const shareStatus = byId('explore-share-status');
  const shareUrl = byId('explore-share-url');
  const number = new Intl.NumberFormat();
  const candidates = [];
  let download;
  let worker;
  let tested = 0;
  let testedBeforeRun = 0;
  let runStart = 0;
  let page;
  let visibleSeeds = '';
  let selected;
  let preview;

  subscribePreferences(preferences => { download = preferences.downloadRankings; });

  function showCandidate(candidate) {
    selected = candidate;
    for (const button of list.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.seed === selected.seed));
    }
    byId('explore-seed').textContent = candidate.seed;
    byId('explore-detail').textContent =
      `${candidate.depth} moves · ${candidate.blocks} movable blocks · ${candidate.fill}% fill · ${candidate.face} exit`;
    play.href = writePuzzleLink(candidate);
    shareStatus.textContent = '';
    shareUrl.hidden = true;
    preview ??= new BoardView(byId('explore-board'), { previewOnly: true });
    preview.setBoard(previewPuzzle(candidate).board);
  }

  function renderCandidates() {
    const { length } = candidates;
    if (!length) return;
    byId('explore-content').hidden = false;
    const pages = Math.ceil(length / PAGE_SIZE);
    const index = page ?? pages - 1;
    const visible = candidates.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE).reverse();
    const seeds = visible.map(candidate => candidate.seed).join(',');
    if (seeds !== visibleSeeds) {
      visibleSeeds = seeds;
      const active = document.activeElement;
      const focus = list.contains(active) ? active.dataset.seed : null;
      list.replaceChildren(...visible.map(candidate => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'explore-candidate';
        button.dataset.seed = candidate.seed;
        button.setAttribute('aria-pressed', String(candidate === selected));
        const seed = document.createElement('strong');
        seed.textContent = candidate.seed;
        const details = document.createElement('span');
        details.textContent = `${candidate.depth} moves · ${candidate.fill}% fill`;
        button.append(seed, details);
        button.addEventListener('click', () => {
          page = index;
          showCandidate(candidate);
        });
        item.append(button);
        return item;
      }));
      if (focus) [...list.querySelectorAll('button')].find(button => button.dataset.seed === focus)?.focus({ preventScroll: true });
    }
    byId('explore-pages').hidden = pages < 2;
    byId('explore-page').textContent = `${index + 1} / ${pages}`;
    byId('explore-newer').disabled = page == null;
    byId('explore-older').disabled = index === 0;
    if (!selected) showCandidate(visible[0]);
  }

  function pageBy(offset) {
    const last = Math.ceil(candidates.length / PAGE_SIZE) - 1;
    const next = Math.max(0, Math.min(last, (page ?? last) + offset));
    page = next === last ? undefined : next;
    renderCandidates();
    showCandidate(candidates[Math.min(candidates.length, (next + 1) * PAGE_SIZE) - 1]);
  }

  function renderProgress() {
    const count = candidates.length;
    byId('explore-progress').textContent =
      `${number.format(count)} candidate${count === 1 ? '' : 's'} · ${number.format(tested)} seed${tested === 1 ? '' : 's'} tested`;
  }

  function finish(message) {
    const focused = document.activeElement === stop;
    worker.terminate();
    worker = null;
    start.hidden = false;
    stop.hidden = true;
    byId('explore-loader').hidden = true;
    save.hidden = !candidates.slice(runStart).some(level => level.version === SLICE_VERSION || level.version === DEEP_SLICE_VERSION);
    status.textContent = message;
    if (focused) start.focus({ preventScroll: true });
  }

  stop.addEventListener('click', () => {
    if (worker) finish('Search stopped. Your candidates are ready to play or share.');
  });
  byId('explore-newer').addEventListener('click', () => pageBy(1));
  byId('explore-older').addEventListener('click', () => pageBy(-1));
  byId('explore-copy').addEventListener('click', () => copyPuzzleLink(play.href, shareUrl, shareStatus));
  save.addEventListener('click', () => {
    const eligible = candidates.slice(runStart).filter(({ version }) => [SLICE_VERSION, DEEP_SLICE_VERSION].includes(version));
    const top = rankLevels(eligible, MAX_RANKED_LEVELS);
    const { run, temporary } = saveLevelCollection({ complete: true, top });
    if (download || temporary) downloadLevelArchive([run], `Hyperslide3D-${run.id.slice(0, 8)}.json`);
    const link = byId('explore-levels');
    link.href = `/levels/?run=${run.id}`;
    link.hidden = false;
    save.hidden = true;
    status.textContent = temporary ? 'Collection available for this tab. An archive was downloaded.' : 'Collection saved in Levels.';
  });
  window.addEventListener('pagehide', () => {
    if (worker) finish('Search stopped when you left the Lab.');
  });

  return {
    start() {
      if (worker) return;
      const min = byId('explore-min').valueAsNumber || 1;
      const max = byId('explore-max').valueAsNumber || null;
      const { version, constraints } = readSpec();
      if (max != null && max < min) {
        status.textContent = 'Maximum moves must be at least the minimum.';
        return;
      }
      if (version === DEEP_SLICE_VERSION && min > constraints.scramble) {
        status.textContent = 'Increase the layout’s maximum solution length to match your minimum moves.';
        return;
      }
      let next;
      try {
        next = new Worker(new URL('../puzzle/explore.worker.js', import.meta.url), { type: 'module' });
      } catch {
        status.textContent = 'Could not start the search.';
        return;
      }
      worker = next;
      testedBeforeRun = tested;
      runStart = candidates.length;
      page = undefined;
      start.hidden = true;
      stop.hidden = false;
      save.hidden = true;
      byId('explore-levels').hidden = true;
      byId('explore-loader').hidden = false;
      status.textContent = 'Searching for playable boards…';
      stop.focus({ preventScroll: true });
      if (matchMedia('(max-width: 690px)').matches) byId('lab-explore').scrollIntoView({ block: 'start' });
      renderCandidates();
      const fail = () => { if (worker === next) finish('The search stopped early. You can start again.'); };
      next.addEventListener('error', fail);
      next.addEventListener('message', ({ data }) => {
        if (worker !== next) return;
        if (data.error) { fail(); return; }
        tested = testedBeforeRun + data.tested;
        candidates.push(...data.candidates);
        renderProgress();
        if (data.candidates.length) renderCandidates();
      });
      next.postMessage({ version, constraints, depthRange: { min, max }, prefix: newSeed() });
    },
  };
}
