import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './lab.css';
import { loadLevelCollection } from './levels/collection.js';
import { PREFLIGHT_REASONS } from './puzzle/slices/preflight.js';
import { REJECTION_LABELS } from './puzzle/chambers/policy.js';
import { previewPuzzle } from './puzzle/index.js';
import { volume } from './puzzle/generation-tools.js';
import { TARGET_ID } from './puzzle/rules.js';
import { BLOCK_VOLUMES, DEFAULT_CONSTRAINTS, DEEP_DEPTH_RANGE, DEEP_FILL_RANGE, DEEP_SLICE_VERSION, FACES, LIMITS, SHAPES, SLICE_VERSION, newSeed, readSpec, specDefaults, writeSpec } from './puzzle/spec.js';
import { BoardView } from './ui/board-view.js';
import { icon } from './ui/icons.js';
import { SolverPanel, solverMarkup, solverPlayerMarkup } from './ui/solver-panel.js';
import { header } from './ui/shared.js';

const volumeOptions = BLOCK_VOLUMES.map(value => `<option value="${value}">${value} ${value === 1 ? 'cell' : 'cells'}</option>`).join('');
const faceOptions = ['Any', ...FACES].map(face => `<option value="${face}">${face === 'Any' ? 'Any face' : face}</option>`).join('');
const shapeOptions = Object.entries(SHAPES).map(([value, label]) => `<option value="${value}">${label}</option>`).join('');

function slider(name, label, suffix = '') {
  const [min, max] = LIMITS[name];
  return `
    <div class="slider-field">
      <div class="slider-heading">
        <label for="${name}">${label}</label><output for="${name}" id="${name}-value"></output>
      </div>
      <input type="range" id="${name}" name="${name}" min="${min}" max="${max}" data-suffix="${suffix}">
    </div>`;
}

document.querySelector('#app').innerHTML = `
  ${header('lab')}
  <main class="workspace lab-workspace">
    <aside class="lab-sidebar" aria-label="Generator settings">
      <div class="intro lab-intro">
        <h1>Generator lab</h1>
        <p>Build a seeded layout, check its difficulty, and try it on the board.</p>
      </div>

      <form class="lab-form" id="lab-form">
        <div class="lab-field">
          <label for="lab-seed">Puzzle seed</label>
          <div class="seed-row lab-seed-row">
            <input id="lab-seed" name="seed" maxlength="40" autocomplete="off" spellcheck="false">
            <button class="button square shuffle-button" id="lab-shuffle" type="button" title="New seed" aria-label="New seed">${icon('shuffle')}</button>
          </div>
        </div>

        <div class="lab-field">
          <label for="generator-style">Generator style</label>
          <div class="lab-select">
            <select id="generator-style" name="v">
              <option value="${DEEP_SLICE_VERSION}">Deep slices</option><option value="${SLICE_VERSION}">Sliced volume</option><option value="2">Open scramble</option>
            </select>${icon('chevron')}
          </div>
        </div>

        <fieldset>
          <legend>Block volume</legend>
          <div class="lab-field-row">
            <div class="lab-field">
              <label for="minCells">Minimum</label>
              <div class="lab-select"><select id="minCells" name="minCells">${volumeOptions}</select>${icon('chevron')}</div>
            </div>
            <div class="lab-field">
              <label for="maxCells">Maximum</label>
              <div class="lab-select"><select id="maxCells" name="maxCells">${volumeOptions}</select>${icon('chevron')}</div>
            </div>
          </div>
          <p class="field-hint" id="volume-hint"></p>
        </fieldset>

        <div class="lab-field-row">
          <div class="lab-field">
            <label for="shape">Shape preference</label>
            <div class="lab-select"><select id="shape" name="shape">${shapeOptions}</select>${icon('chevron')}</div>
          </div>
          <div class="lab-field">
            <label for="face">Exit face</label>
            <div class="lab-select"><select id="face" name="face">${faceOptions}</select>${icon('chevron')}</div>
          </div>
        </div>

        ${slider('fill', 'Target fill', '%')}
        <div id="scramble-settings">
          ${slider('scramble', 'Scramble slides')}
          <p class="field-hint" id="scramble-hint">The generator starts with the target cube at the exit and makes legal slides inside the board. Reversing them opens a route back to the exit.</p>
        </div>
        <div class="lab-form-actions">
          <button class="button primary" type="submit">Generate preview</button>
          <button class="button" type="button" id="lab-defaults">Defaults</button>
        </div>
      </form>
    </aside>

    <div class="lab-results" id="lab-results">
      <div class="lab-preview-heading">
        <div><h2>Layout preview</h2><p id="preview-seed"></p></div>
        <a class="button primary" id="play-layout" href="/">Play this layout</a>
      </div>
      <div id="lab-board"></div>
      ${solverPlayerMarkup}

      <div class="lab-validation" id="lab-validation" role="status" hidden></div>
      <section class="lab-metrics" aria-label="Generated layout stats">
        <div><span>Blocks</span><strong id="placed-count"></strong></div>
        <div><span>Actual fill</span><strong id="actual-fill"></strong></div>
        <div><span id="layout-secondary-label"></span><strong id="layout-secondary-value"></strong></div>
        <div><span id="layout-last-label"></span><strong id="layout-last-value"></strong></div>
      </section>
      <p class="lab-result-note" id="layout-note" role="status"></p>
      <section class="volume-summary" aria-labelledby="volume-heading">
        <h3 id="volume-heading">Block volumes</h3>
        <ul id="volume-list"></ul>
      </section>
      ${solverMarkup}
    </div>
  </main>
`;

const byId = id => document.getElementById(id);
const form = byId('lab-form');
const playLink = byId('play-layout');
const view = new BoardView(byId('lab-board'), { previewOnly: true });
const initialParams = new URLSearchParams(location.search);
const featured = initialParams.size === 0 ? loadLevelCollection().top[0] : null;
const previewSpec = featured ?? readSpec(initialParams);
const controls = Object.fromEntries([...form.elements].filter(input => input.name).map(input => [input.name, input]));
let timer;
let playRoute;
const solver = new SolverPanel(document.querySelector('.solver-panel'), byId('solution-player'), view, {
  beforeSolve: () => {
    if (timer) generatePreview();
  },
  onValidation: renderValidation,
});

function updateSlider(input) {
  const label = byId(`${input.name}-value`);
  label.value = `${input.value}${input.dataset.suffix}`;
  input.setAttribute('aria-valuetext', label.value);
  const ratio = ((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
  input.style.setProperty('--range-progress', `${ratio}%`);
}

function applyValues(spec) {
  const deep = spec.version === DEEP_SLICE_VERSION;
  controls.seed.value = spec.seed;
  controls.v.value = spec.version;
  byId('volume-hint').textContent = spec.version !== 2
    ? 'Kept slices become movable blocks. Unused cells are empty.'
    : 'The target cube always occupies one cell.';
  controls.fill.max = (deep ? DEEP_FILL_RANGE : LIMITS.fill)[1];
  controls.scramble.max = (deep ? DEEP_DEPTH_RANGE : LIMITS.scramble)[1];
  document.querySelector('label[for="scramble"]').textContent = deep ? 'Maximum solution length' : 'Scramble slides';
  byId('scramble-hint').textContent = deep
    ? 'Search reachable positions and prefer the farthest start within this move limit.'
    : 'The generator starts with the target cube at the exit and makes legal slides inside the board. Reversing them opens a route back to the exit.';
  for (const [key, value] of Object.entries(spec.constraints)) controls[key].value = value;
  updateSlider(controls.fill);
  updateSlider(controls.scramble);
}

function permitPlay(allowed) {
  if (allowed) playLink.href = playRoute;
  else playLink.removeAttribute('href');
  playLink.setAttribute('aria-disabled', String(!allowed));
}

function renderValidation(validation, error) {
  const box = byId('lab-validation');
  const heading = document.createElement('strong');
  if (!validation) {
    box.dataset.state = error ? 'rejected' : 'pending';
    heading.textContent = error ?? 'Validating layout…';
    box.replaceChildren(heading);
    permitPlay(false);
    return;
  }
  const { accepted, reason, metrics, issues, branching } = validation;
  box.dataset.state = accepted ? 'accepted' : 'rejected';
  const depthLabel = solver.mode === 'deep' ? 'Below 20 moves' : 'Outside the 10–15 move range';
  const rejected = reason === 'preflight' ? 'Failed slice checks' : reason === 'depth' ? depthLabel : REJECTION_LABELS[reason];
  heading.textContent = accepted
    ? 'Eligible for Levels'
    : rejected;
  box.replaceChildren(heading);
  for (const issue of issues ?? []) {
    const line = document.createElement('span');
    line.textContent = PREFLIGHT_REASONS[issue];
    box.append(line);
  }
  if (metrics) {
    const line = document.createElement('span');
    line.textContent = `The solution uses ${metrics.macroMoves} moves across ${metrics.distinctBlocks} blocks with ${metrics.blockSwitches} switches. Chain depth is ${metrics.blockingChainDepth} and ${Math.round(metrics.glideRatio * 100)}% of target moves are open glides.${branching == null ? '' : ` It averages ${branching.toFixed(1)} alternatives per move.`}`;
    box.append(line);
  }
  permitPlay(accepted);
}

function renderVolumes(pieces) {
  const tally = new Map();
  for (const piece of pieces) {
    if (piece.id === TARGET_ID) continue;
    const cells = volume(piece.size);
    tally.set(cells, (tally.get(cells) ?? 0) + 1);
  }
  const items = [...tally].sort(([first], [second]) => first - second).map(([cells, count]) => {
    const item = document.createElement('li');
    item.textContent = `${cells} ${cells === 1 ? 'cell' : 'cells'} × ${count}`;
    return item;
  });
  byId('volume-list').replaceChildren(...items);
}

function generatePreview() {
  clearTimeout(timer);
  timer = null;
  const data = new FormData(form);
  const spec = readSpec(new URLSearchParams(data));
  const { board, stats, preflight, depth } = previewPuzzle(spec);
  const deep = spec.version === DEEP_SLICE_VERSION;
  const sliced = deep || spec.version === SLICE_VERSION;
  const validationMode = deep ? 'deep' : sliced ? 'slice' : 'open';
  applyValues(spec);
  view.setBoard(board);
  playRoute = writeSpec(spec);
  byId('lab-levels-link').href = sliced ? writeSpec(spec, '/levels/') : '/levels/';
  byId('lab-validation').hidden = validationMode === 'open';
  permitPlay(validationMode === 'open');
  solver.setLayout(board, { mode: validationMode, preflight });
  window.history.replaceState(null, '', writeSpec(spec, '/lab/'));
  byId('preview-seed').textContent = `${spec.seed} (${board.exit.face} exit)`;
  byId('placed-count').textContent = stats.blocks;
  const fill = Math.round(100 * stats.occupiedCells / stats.totalCells);
  byId('actual-fill').textContent = `${fill}%`;
  byId('layout-secondary-label').textContent = deep ? 'Shortest exit' : 'Scramble slides';
  byId('layout-secondary-value').textContent = deep ? (depth == null ? 'Unavailable' : `${depth} moves`)
    : `${stats.scrambleSlides} / ${spec.constraints.scramble}`;
  byId('layout-last-label').textContent = sliced ? 'Empty cells' : 'Move lower bound';
  byId('layout-last-value').textContent = sliced ? stats.totalCells - stats.occupiedCells : `≥ ${stats.minMoves}`;
  const notes = [];
  const targetCells = Math.round(spec.constraints.fill / 100 * stats.totalCells);
  if (stats.occupiedCells < targetCells) notes.push(`Placed ${stats.occupiedCells} of ${targetCells} target cells with these block sizes.`);
  if (deep && depth == null) notes.push('Showing a regular slice preview. Try another seed for a deep layout.');
  if (!deep && stats.scrambleSlides < spec.constraints.scramble) notes.push('This layout used a shorter scramble.');
  byId('layout-note').textContent = notes.join(' ');
  renderVolumes(board.pieces);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  generatePreview();
  if (matchMedia('(max-width: 690px)').matches) byId('lab-results').scrollIntoView({ block: 'start' });
});
form.addEventListener('input', event => {
  const { name } = event.target;
  if (event.target.type === 'range') updateSlider(event.target);
  if (name === 'v') {
    const version = Number(controls.v.value);
    const defaults = specDefaults(version);
    const spec = readSpec(new URLSearchParams(new FormData(form)));
    applyValues({ ...spec, constraints: { ...spec.constraints, fill: defaults.fill, scramble: defaults.scramble } });
  }
  if (Number(controls.minCells.value) > Number(controls.maxCells.value)) {
    if (name === 'minCells') controls.maxCells.value = controls.minCells.value;
    if (name === 'maxCells') controls.minCells.value = controls.maxCells.value;
  }
  permitPlay(false);
  if (solver.checksLayout) {
    solver.stop();
    renderValidation(null);
  }
  clearTimeout(timer);
  timer = setTimeout(generatePreview, name === 'seed' ? 450 : 170);
});
playLink.addEventListener('click', event => {
  if (timer) generatePreview();
  if (playLink.getAttribute('aria-disabled') === 'true') event.preventDefault();
});
byId('lab-shuffle').addEventListener('click', () => {
  controls.seed.value = newSeed();
  generatePreview();
});
byId('lab-defaults').addEventListener('click', () => {
  const version = Number(controls.v.value);
  applyValues({
    version,
    seed: controls.seed.value,
    constraints: specDefaults(version),
  });
  generatePreview();
});
controls.scramble.value = DEFAULT_CONSTRAINTS.scramble;
applyValues(previewSpec);
generatePreview();
