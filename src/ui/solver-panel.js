import { DEEP_SEARCH, SLICE_SOLVE_BUDGET } from '../puzzle/slices/policy.js';
import { moveBlock } from '../puzzle/rules.js';
import { DEFAULT_SOLVE_BUDGET } from '../puzzle/solver/budget.js';
import { CELL_COUNT } from '../puzzle/grid.js';
import { axes } from './axes.js';
import { pieceLabel } from './piece-label.js';

export const solverMarkup = `
  <section class="solver-panel" aria-labelledby="solver-heading">
    <div class="solver-heading">
      <h2 id="solver-heading">Shortest-path solver</h2>
      <p>Check the current layout against a minimum move count.</p>
    </div>
    <form class="solver-form">
      <div class="solver-fields">
        <label>Minimum moves<input name="minimum" type="number" min="1" max="999" value="8" required></label>
        <label>State budget<input name="maxNodes" type="number" min="1" max="1000000" value="${DEFAULT_SOLVE_BUDGET.maxNodes}" required></label>
        <label>Time budget (ms)<input name="maxMs" type="number" min="1" max="10000" value="${DEFAULT_SOLVE_BUDGET.maxMs}" required></label>
      </div>
      <div class="solver-actions">
        <button class="button primary solver-run" type="submit">Solve layout</button>
        <button class="button solver-cancel" type="button" hidden>Cancel</button>
      </div>
    </form>
    <div class="solver-summary" role="status" aria-live="polite"></div>
    <div class="solver-playback" hidden>
      <button class="button solver-watch" type="button">Follow on board</button>
      <details class="solver-details">
        <summary>All moves</summary>
        <ol class="solver-moves"></ol>
      </details>
    </div>
  </section>
`;

export const solverPlayerMarkup = `
  <div class="solver-player" id="solution-player" aria-label="Solution playback" hidden>
    <p class="solver-step" role="status"></p>
    <div class="solver-actions">
      <button class="button solver-prev" type="button">Previous</button>
      <button class="button solver-next" type="button">Next move</button>
    </div>
  </div>
`;

function moveLabel(move) {
  const name = pieceLabel(move.id);
  const direction = move.distance > 0 ? '+' : '−';
  return `${name} ${direction}${axes[move.axis]} ${Math.abs(move.distance)}${move.to === CELL_COUNT ? ' (exit)' : ''}`;
}

export class SolverPanel {
  constructor(root, player, view, { beforeSolve, onValidation }) {
    this.view = view;
    this.onValidation = onValidation;
    this.form = root.querySelector('.solver-form');
    this.runButton = root.querySelector('.solver-run');
    this.cancelButton = root.querySelector('.solver-cancel');
    this.summary = root.querySelector('.solver-summary');
    this.playback = root.querySelector('.solver-playback');
    this.player = player;
    this.stepLabel = player.querySelector('.solver-step');
    this.previous = player.querySelector('.solver-prev');
    this.next = player.querySelector('.solver-next');
    this.moves = root.querySelector('.solver-moves');
    this.details = root.querySelector('.solver-details');
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      beforeSolve();
      this.solve();
    });
    this.form.elements.minimum.addEventListener('input', () => {
      if (this.result) this.showResult();
    });
    this.cancelButton.addEventListener('click', () => {
      this.stop();
      this.summary.textContent = 'Search canceled.';
      if (this.checksLayout) this.onValidation(null, 'Validation canceled.');
      this.runButton.focus();
    });
    root.querySelector('.solver-watch').addEventListener('click', () => {
      this.view.playfield.scrollIntoView({ block: 'start' });
      (this.next.disabled ? this.previous : this.next).focus({ preventScroll: true });
    });
    this.previous.addEventListener('click', () => this.showStep(this.step - 1));
    this.next.addEventListener('click', () => this.showStep(this.step + 1));
  }

  setLayout(board, { mode = 'open', preflight } = {}) {
    this.preflight = preflight;
    this.stop();
    this.board = board;
    if (this.mode !== mode) {
      const budget = mode === 'deep' ? { ...SLICE_SOLVE_BUDGET, maxMs: DEEP_SEARCH.maxSolveMs }
        : mode === 'slice' ? SLICE_SOLVE_BUDGET : DEFAULT_SOLVE_BUDGET;
      this.form.elements.maxNodes.max = mode === 'open' ? 1_000_000 : budget.maxNodes;
      this.form.elements.maxMs.max = mode === 'open' ? 10_000 : budget.maxMs;
      this.form.elements.maxNodes.value = budget.maxNodes;
      this.form.elements.maxMs.value = budget.maxMs;
    }
    this.mode = mode;
    this.checksLayout = mode !== 'open';
    this.result = null;
    this.resetPlayback();
    this.summary.textContent = '';
    if (preflight && !preflight.passed) {
      this.runButton.disabled = true;
      this.summary.textContent = 'Solver skipped by the slice checks.';
      this.onValidation({ accepted: false, reason: 'preflight', issues: preflight.issues });
    } else if (this.checksLayout) this.solve();
  }

  resetPlayback() {
    this.player.hidden = true;
    this.playback.hidden = true;
    this.details.open = false;
    this.moves.replaceChildren();
    this.step = 0;
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.runButton.disabled = this.preflight?.passed === false;
    this.runButton.textContent = 'Solve layout';
    this.cancelButton.hidden = true;
  }

  fail(message, worker) {
    if (this.worker !== worker) return;
    this.stop();
    this.summary.textContent = message;
    if (this.checksLayout) this.onValidation(null, message);
  }

  solve() {
    if (!this.board || this.worker || this.preflight?.passed === false) return;
    this.result = null;
    this.resetPlayback();
    this.view.updateBoard(this.board);
    this.summary.textContent = 'Searching for the shortest route…';
    if (this.checksLayout) this.onValidation(null);
    let worker;
    try {
      worker = new Worker(new URL('../puzzle/solver/solver.worker.js', import.meta.url), { type: 'module' });
    } catch (error) {
      this.summary.textContent = `Could not start the solver. ${error.message}`;
      if (this.checksLayout) this.onValidation(null, this.summary.textContent);
      return;
    }
    this.worker = worker;
    this.runButton.disabled = true;
    this.runButton.textContent = 'Solving…';
    this.cancelButton.hidden = false;
    worker.addEventListener('error', () => this.fail('Could not run the solver worker.', worker));
    worker.addEventListener('message', ({ data }) => {
      if (this.worker !== worker) return;
      if (data.error) {
        this.fail(`Could not solve this layout. ${data.error}`, worker);
        return;
      }
      this.stop();
      this.result = data.result;
      if (this.checksLayout) this.onValidation(data.validation);
      if (this.result) this.showResult();
      if (this.result?.solvable) this.preparePlayback();
    });
    worker.postMessage({
      board: this.board,
      mode: this.mode,
      preflight: this.preflight,
      budget: {
        maxNodes: this.form.elements.maxNodes.valueAsNumber,
        maxMs: this.form.elements.maxMs.valueAsNumber,
      },
    });
  }

  showResult() {
    const { status, moveCount, elapsedMs, nodesExpanded, budgetReason } = this.result;
    const metrics = `${nodesExpanded.toLocaleString()} ${nodesExpanded === 1 ? 'state' : 'states'} expanded in ${elapsedMs.toFixed(1)} ms`;
    let message;
    if (status === 'solved') {
      const minimum = this.form.elements.minimum.valueAsNumber;
      const verdict = Number.isFinite(minimum)
        ? moveCount >= minimum ? 'Meets your minimum.' : 'Below your minimum.'
        : '';
      message = `Shortest solution: ${moveCount} ${moveCount === 1 ? 'move' : 'moves'}. ${verdict}`.trim();
    } else if (status === 'unsolvable') {
      message = 'Unsolvable. No legal route reaches the exit.';
    } else {
      message = `${budgetReason === 'time' ? 'Time' : 'State'} budget reached. Shortest path is unverified.`;
    }
    const title = document.createElement('strong');
    title.textContent = message;
    const stats = document.createElement('span');
    stats.textContent = metrics;
    this.summary.replaceChildren(title, stats);
  }

  preparePlayback() {
    const { path } = this.result;
    this.frames = [this.board];
    const items = [];
    for (const move of path) {
      const next = moveBlock(this.frames.at(-1), move.id, move.axis, move.distance);
      if (!next) {
        this.summary.textContent = 'The solution could not be replayed against the board rules.';
        return;
      }
      this.frames.push(next);
      const item = document.createElement('li');
      item.textContent = moveLabel(move);
      items.push(item);
    }
    this.moves.replaceChildren(...items);
    this.playback.hidden = this.player.hidden = path.length === 0;
    this.showStep(0);
  }

  showStep(step) {
    const { path } = this.result;
    const move = path[step - 1];
    this.step = step;
    this.view.cancelDrag();
    this.view.updateBoard(this.frames[step]);
    this.view.select(move?.id ?? null);
    this.stepLabel.textContent = move ? `Move ${step} of ${path.length} (${moveLabel(move)})` : `Start (${path.length} moves)`;
    this.previous.disabled = step === 0;
    this.next.disabled = step === path.length;
  }
}
