import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './challenge.css';
import { loadGameSave, restoreMoves, saveGame } from './levels/run-score.js';
import { subscribePreferences } from './preferences.js';
import { previewPuzzle } from './puzzle/index.js';
import { hasEscaped, moveBlock } from './puzzle/rules.js';
import { readPuzzleLink, writePuzzleLink } from './puzzle/share-link.js';
import { DEEP_SLICE_VERSION } from './puzzle/spec.js';
import { axes } from './ui/axes.js';
import { BoardView } from './ui/board-view.js';
import { icon } from './ui/icons.js';
import { pieceLabel } from './ui/piece-label.js';
import { playPuzzleSound } from './ui/puzzle-audio.js';

const app = document.getElementById('app');
const spec = readPuzzleLink(new URLSearchParams(location.search));
const layout = spec && previewPuzzle(spec);
if (layout && !(spec.version === DEEP_SLICE_VERSION && layout.preflight?.passed === false)) {
  playChallenge(layout.board, writePuzzleLink(spec));
} else {
  app.innerHTML = `<main class="challenge-page">
    <h1>Puzzle unavailable</h1>
    <p>This puzzle link is incomplete or could not be loaded.</p>
  </main>`;
}

function playChallenge(initial, key) {
  app.innerHTML = `
    <main class="challenge-page">
      <div class="challenge-header">
        <div class="challenge-title"><img src="/hyperslide.svg" width="32" height="32" alt=""><h1>Shared puzzle</h1></div>
        <div class="challenge-controls">
          <div class="challenge-counter"><span>Moves</span><output id="challenge-moves">0</output></div>
          <button class="button" type="button" id="challenge-undo">${icon('undo')} Undo</button>
          <button class="button" type="button" id="challenge-restart">${icon('reset')} Restart</button>
        </div>
      </div>
      <div class="board-slot board-slot--play" id="challenge-board"></div>
      <details class="selection challenge-keys">
        <summary>Keyboard controls</summary>
        <label for="challenge-piece">Block</label>
        <select id="challenge-piece"></select>
        <div class="axis-controls">
          ${axes.map((axis, index) => `<div class="axis-pair">
            <button type="button" data-axis="${index}" data-direction="-1" aria-label="Slide one cell along negative ${axis}">−${axis}</button>
            <button type="button" data-axis="${index}" data-direction="1" aria-label="Slide one cell along positive ${axis}">+${axis}</button>
          </div>`).join('')}
        </div>
      </details>
    </main>`;

  const byId = id => document.getElementById(id);
  const picker = byId('challenge-piece');
  const buttons = [...app.querySelectorAll('[data-axis]')];
  const undo = byId('challenge-undo');
  const restart = byId('challenge-restart');
  const { history, moves, board: restored } = restoreMoves(initial, loadGameSave(key).moves);
  let board = restored;
  let selected;
  let sound;
  subscribePreferences(preferences => { sound = preferences.sound; });
  const view = new BoardView(byId('challenge-board'), {
    assists: false,
    overlay: `<section class="win-card challenge-win" id="challenge-win" hidden>
      <span class="win-icon">${icon('check')}</span>
      <div role="status"><h2>Puzzle cleared</h2><p id="challenge-result"></p></div>
      <button class="button primary" type="button" id="challenge-replay">Replay</button>
    </section>`,
    onSelect: select,
    onSlide: slide,
    onInvalid: piece => {
      view.flash('That move is blocked.');
      if (sound) playPuzzleSound('blocked', piece);
    },
  });

  function select(id) {
    selected = id;
    picker.value = id ?? '';
    view.select(id);
    for (const button of buttons) button.disabled = !id || hasEscaped(board);
  }

  function render() {
    const won = hasEscaped(board);
    byId('challenge-moves').textContent = moves.length;
    undo.disabled = history.length === 0;
    restart.disabled = history.length === 0;
    picker.disabled = won;
    byId('challenge-result').textContent = `Solved in ${moves.length} ${moves.length === 1 ? 'move' : 'moves'}.`;
    byId('challenge-win').hidden = !won;
    select(selected);
  }

  function apply(next) {
    view.cancelDrag();
    board = next;
    saveGame(key, { moves });
    view.flash('');
    view.updateBoard(board);
    render();
  }

  function slide(id, axis, distance) {
    const next = moveBlock(board, id, axis, distance);
    if (!next) {
      view.flash('That move is blocked.');
      return;
    }
    history.push(board);
    moves.push({ id, axis, distance });
    apply(next);
    const won = hasEscaped(board);
    if (sound) playPuzzleSound(won ? 'exit' : 'slide', board.pieces.find(piece => piece.id === id));
    if (won) byId('challenge-replay').focus({ preventScroll: true });
  }

  picker.replaceChildren(new Option('Select a block', ''), ...initial.pieces.map(piece => new Option(pieceLabel(piece.id), piece.id)));
  picker.addEventListener('change', () => select(picker.value || null));
  for (const button of buttons) {
    button.addEventListener('click', () => slide(selected, Number(button.dataset.axis), Number(button.dataset.direction)));
  }
  undo.addEventListener('click', () => {
    if (!history.length) return;
    moves.pop();
    apply(history.pop());
  });
  function reset() {
    history.length = 0;
    moves.length = 0;
    selected = null;
    apply(initial);
  }
  restart.addEventListener('click', reset);
  byId('challenge-replay').addEventListener('click', () => {
    reset();
    view.scene?.canvas.focus({ preventScroll: true });
  });
  view.setBoard(board, { animateEntrance: true });
  render();
}
