import { DEEP_SEARCH, SLICE_SOLVE_BUDGET } from '../puzzle/slices/policy.js';
import { moveBlock } from '../puzzle/rules.js';
import { DEFAULT_SOLVE_BUDGET } from '../puzzle/solver/budget.js';
import { CELL_COUNT } from '../puzzle/grid.js';
import { axes } from './axes.js';
import { pieceLabel } from './piece-label.js';
import { SearchMap, searchMapMarkup, searchTotals } from './search-map.js';

const number = new Intl.NumberFormat();

export const solverMarkup = `
  <section class="solver-panel" id="lab-solver" aria-labelledby="solver-heading">
    <div class="solver-heading">
      <div><h2 id="solver-heading">Solve the puzzle</h2>
      <p>Find the shortest route from the preview board to the exit.</p></div>
      <div class="solver-actions">
        <button class="button primary solver-run" type="submit" form="lab-solver-form">Find shortest route</button>
        <button class="button solver-cancel" type="button" hidden>Stop</button>
      </div>
    </div>
    <form class="solver-form" id="lab-solver-form">
      <details class="lab-disclosure">
        <summary>Search limits</summary>
        <div class="solver-fields">
          <label>Time limit (seconds)<input name="maxSeconds" type="number" min="0.001" max="10" step="0.001" required></label>
          <label>Expansion limit<input name="maxNodes" type="number" min="1" max="1000000" required></label>
          <label>Minimum route length <small>Optional</small><input name="minimum" type="number" min="1" max="999"></label>
        </div>
        <p class="field-hint">The solver stops at either limit. The optional minimum only checks the result.</p>
      </details>
    </form>
    <p class="solver-summary" role="status" aria-live="polite"></p>
    <dl class="solver-totals" hidden></dl>
    <div class="solver-playback" hidden>
      <button class="button solver-watch" type="button">Replay solution</button>
      <details class="lab-disclosure solver-details">
        <summary>Solution moves</summary>
        <ol class="solver-moves"></ol>
      </details>
    </div>
    ${searchMapMarkup}
    <div class="lab-validation" id="lab-validation" hidden></div>
  </section>
`;

export const solverPlayerMarkup = `
  <div class="solver-player" id="solution-player" aria-label="Solution playback" hidden>
    <p class="solver-step" role="status"></p>
    <div class="solver-actions">
      <button class="button solver-prev" type="button">Previous</button>
      <button class="button solver-next" type="button">Next move</button>
    </div>
    <input class="solver-scrubber" type="range" aria-label="Solution move" min="0" step="1">
  </div>
`;

function moveLabel(move) {
  const name = pieceLabel(move.id);
  const direction = move.distance > 0 ? '+' : '−';
  return `${name} ${direction}${axes[move.axis]} ${Math.abs(move.distance)}${move.to === CELL_COUNT ? ' (exit)' : ''}`;
}

export class SolverPanel {
  constructor(root, player, view, { onValidation }) {
    this.view = view;
    this.onValidation = onValidation;
    this.form = root.querySelector('.solver-form');
    this.runButton = root.querySelector('.solver-run');
    this.cancelButton = root.querySelector('.solver-cancel');
    this.summary = root.querySelector('.solver-summary');
    this.totals = root.querySelector('.solver-totals');
    this.map = new SearchMap(root.querySelector('.search-map'));
    this.playback = root.querySelector('.solver-playback');
    this.player = player;
    this.stepLabel = player.querySelector('.solver-step');
    this.previous = player.querySelector('.solver-prev');
    this.next = player.querySelector('.solver-next');
    this.scrubber = player.querySelector('.solver-scrubber');
    this.moves = root.querySelector('.solver-moves');
    this.details = root.querySelector('.solver-details');
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      this.solve();
    });
    this.form.elements.minimum.addEventListener('input', () => {
      if (this.result) this.showResult();
    });
    this.cancelButton.addEventListener('click', () => {
      this.stop();
      this.summary.textContent = this.progress ? 'Search stopped. The map shows the last reported progress.' : 'Search stopped.';
      if (this.progress) this.showCounts(this.progress, true);
      this.onValidation(null);
      this.runButton.focus();
    });
    root.querySelector('.solver-watch').addEventListener('click', () => {
      this.player.scrollIntoView({ block: 'nearest' });
      this.scrubber.focus({ preventScroll: true });
    });
    this.previous.addEventListener('click', () => this.showStep(this.step - 1));
    this.next.addEventListener('click', () => this.showStep(this.step + 1));
    this.scrubber.addEventListener('input', () => this.showStep(this.scrubber.valueAsNumber));
  }

  setLayout(board, { mode = 'open', preflight, unavailable = false } = {}) {
    this.board = unavailable ? null : board;
    this.preflight = preflight;
    this.stop();
    if (this.mode !== mode) {
      const budget = mode === 'deep' ? { ...SLICE_SOLVE_BUDGET, maxMs: DEEP_SEARCH.maxSolveMs }
        : mode === 'slice' ? SLICE_SOLVE_BUDGET : DEFAULT_SOLVE_BUDGET;
      this.form.elements.maxNodes.max = mode === 'open' ? 1_000_000 : budget.maxNodes;
      this.form.elements.maxSeconds.max = mode === 'open' ? 10 : budget.maxMs / 1_000;
      this.form.elements.maxNodes.value = budget.maxNodes;
      this.form.elements.maxSeconds.value = budget.maxMs / 1_000;
    }
    this.mode = mode;
    this.resetResults();
    this.summary.textContent = unavailable ? 'Generate a deep board to run the solver.' : 'Ready to search.';
    this.onValidation(null);
  }

  resetResults() {
    this.result = null;
    this.progress = null;
    this.player.hidden = true;
    this.playback.hidden = true;
    this.totals.hidden = true;
    this.details.open = false;
    this.moves.replaceChildren();
    this.map.clear();
    this.step = 0;
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.runButton.disabled = !this.board;
    this.runButton.textContent = 'Find shortest route';
    this.cancelButton.hidden = true;
  }

  fail(message, worker) {
    if (this.worker !== worker) return;
    this.stop();
    this.summary.textContent = message;
    this.onValidation(null);
  }

  solve() {
    if (!this.board || this.worker) return;
    this.resetResults();
    this.view.updateBoard(this.board);
    this.view.select(null);
    this.summary.textContent = 'Searching from the starting board and the exit…';
    this.onValidation(null);
    let worker;
    try {
      worker = new Worker(new URL('../puzzle/solver/solver.worker.js', import.meta.url), { type: 'module' });
    } catch {
      this.summary.textContent = 'Could not start the solver.';
      return;
    }
    this.worker = worker;
    this.runButton.disabled = true;
    this.runButton.textContent = 'Searching…';
    this.cancelButton.hidden = false;
    worker.addEventListener('error', () => this.fail('Could not run the solver.', worker));
    worker.addEventListener('message', ({ data }) => {
      if (this.worker !== worker) return;
      if (data.error) {
        this.fail(`Could not solve this layout. ${data.error}`, worker);
        return;
      }
      if (data.progress) {
        this.progress = data.progress;
        this.showCounts(this.progress);
        return;
      }
      this.stop();
      this.result = data.result;
      this.showResult();
      this.showCounts(this.result, true);
      this.onValidation(data.validation);
      if (this.result.solvable) this.preparePlayback();
    });
    worker.postMessage({
      board: this.board,
      mode: this.mode,
      preflight: this.preflight,
      budget: {
        maxNodes: this.form.elements.maxNodes.valueAsNumber,
        maxMs: Math.round(1_000 * this.form.elements.maxSeconds.valueAsNumber),
      },
    });
  }

  showCounts({ search, nodesExpanded, elapsedMs }, showMap = false) {
    const { fromStart, fromExit } = searchTotals(search);
    const elapsed = elapsedMs >= 1_000 ? `${(elapsedMs / 1_000).toFixed(2)} s` : `${Math.round(elapsedMs)} ms`;
    const stats = [
      ['Board arrangements found', number.format(fromStart)],
      ['Exit patterns found', number.format(fromExit)],
      ['Entries expanded', number.format(nodesExpanded)],
      ['Search time', elapsed],
    ];
    this.totals.replaceChildren(...stats.map(([label, value]) => {
      const group = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      group.append(term, description);
      return group;
    }));
    this.totals.hidden = false;
    if (showMap) this.map.setSearch(search);
  }

  showResult() {
    const { status, moveCount, budgetReason } = this.result;
    if (status === 'solved') {
      const minimum = this.form.elements.minimum.valueAsNumber;
      const verdict = Number.isFinite(minimum)
        ? moveCount >= minimum ? ` Meets the ${minimum}-move minimum.` : ` Below the ${minimum}-move minimum.`
        : '';
      this.summary.textContent = `Shortest route: ${moveCount} ${moveCount === 1 ? 'move' : 'moves'}.${verdict}`;
    } else if (status === 'unsolvable') {
      this.summary.textContent = 'No legal route reaches the exit.';
    } else {
      const limit = budgetReason === 'time' ? 'Time' : 'Expansion';
      this.summary.textContent = `${limit} limit reached. The shortest route is still unknown.`;
    }
  }

  preparePlayback() {
    const { path } = this.result;
    this.frames = [this.board];
    const items = [];
    for (const [index, move] of path.entries()) {
      const next = moveBlock(this.frames.at(-1), move.id, move.axis, move.distance);
      if (!next) {
        this.summary.textContent = 'The solution could not be replayed against the board rules.';
        return;
      }
      this.frames.push(next);
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = moveLabel(move);
      button.addEventListener('click', () => this.showStep(index + 1));
      item.append(button);
      items.push(item);
    }
    this.moves.replaceChildren(...items);
    this.playback.hidden = this.player.hidden = path.length === 0;
    this.scrubber.max = path.length;
    this.showStep(0);
  }

  showStep(step) {
    const { path } = this.result;
    const move = path[step - 1];
    this.step = step;
    this.scrubber.value = step;
    this.view.cancelDrag();
    this.view.updateBoard(this.frames[step]);
    this.view.select(move?.id ?? null);
    this.stepLabel.textContent = move ? `Move ${step} of ${path.length} (${moveLabel(move)})` : `Start of solution (${path.length} moves)`;
    this.scrubber.setAttribute('aria-valuetext', this.stepLabel.textContent);
    this.previous.disabled = step === 0;
    this.next.disabled = step === path.length;
  }
}
