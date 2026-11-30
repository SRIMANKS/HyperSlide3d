import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import { subscribePreferences } from './preferences.js';
import { findSavedLevel, loadLevelCollection, loadLevelRuns } from './levels/collection.js';
import { loadGameSave, restoreMoves, saveGame, scoreRun } from './levels/run-score.js';
import { buildPuzzle, previewPuzzle } from './puzzle/index.js';
import { findOpeningMove } from './puzzle/opening.js';
import { availableSlides, hasEscaped, moveBlock, slideLimit, TARGET_ID } from './puzzle/rules.js';
import { SLICE_SOLVE_BUDGET } from './puzzle/slices/policy.js';
import { SLICE_VERSION, newSeed, normalizeSeed, readSpec, specDefaults, writeSpec } from './puzzle/spec.js';
import { axes } from './ui/axes.js';
import { BoardView } from './ui/board-view.js';
import { pieceLabel } from './ui/piece-label.js';
import { gameMarkup, winMarkup } from './ui/game-markup.js';
import { icon } from './ui/icons.js';
import { playPuzzleSound } from './ui/puzzle-audio.js';

document.querySelector('#app').innerHTML = gameMarkup;

const byId = id => document.getElementById(id);
const seedInput = byId('seed');
const pieceSelect = byId('piece');
const moveButtons = [...document.querySelectorAll('[data-axis]')];
let history = [];
let moves = [];
let future = [];
let palette;
let sound;
const view = new BoardView(byId('board'), {
  overlay: winMarkup, onSelect: selectPiece, onSlide: slide, onInvalid: piece => playSound('blocked', piece),
});
let spec;
let board;
let initial;
let selected = null;
let target = null;
let bestMoves = null;
let gameKey;
let targetWorker;
const saveStatus = byId('game-save-status');
const blockedPanel = byId('board-blocked');
const blockedMessage = byId('board-blocked-message');
const openingButton = byId('board-opening');
let hintBoard;
let hintPiece;
let opening;
let hintWorker;
let moveHint;
const hintButton = byId('ask-hint');
const hintStatus = byId('hint-status');
const timeline = byId('move-timeline');
const checkIcon = icon('check');
const crownIcon = icon('crown');
subscribePreferences((preferences, colors) => {
  palette = colors;
  sound = preferences.sound;
  updateSwatch();
});

function playSound(kind, piece) {
  if (sound) playPuzzleSound(kind, piece);
}

function updateSwatch() {
  const piece = board?.pieces.find(item => item.id === selected);
  byId('piece-swatch').style.setProperty('--piece-color', piece ? palette.pieces[piece.color] : 'transparent');
}

function pieceName(piece) {
  if (piece.id === TARGET_ID) return 'Target cube';
  return `${pieceLabel(piece.id)} · ${piece.size.join(' × ')}`;
}

function updateBlockedPanel(piece, movable, won) {
  const blocked = piece && !won && !movable.has(piece.id);
  blockedPanel.hidden = !blocked;
  if (!blocked || (hintBoard === board && hintPiece === piece.id)) return;
  hintBoard = board;
  hintPiece = piece.id;
  opening = null;
  blockedMessage.textContent = `${pieceLabel(piece.id)} has no room to slide.`;
  openingButton.textContent = 'Show a move';
  openingButton.hidden = movable.size === 0;
}

function formatDirection(move) {
  const sign = move.distance < 0 ? '−' : '+';
  const cells = Math.abs(move.distance);
  return `${sign}${axes[move.axis]}${cells > 1 ? ` ${cells} cells` : ''}`;
}

openingButton.addEventListener('click', () => {
  if (opening) {
    const move = opening;
    view.cancelDrag();
    selectPiece(move.id);
    view.flash(`Slide ${pieceLabel(move.id)} ${formatDirection(move)}.`);
    (view.scene?.canvas ?? pieceSelect).focus({ preventScroll: true });
    return;
  }

  opening = findOpeningMove(board, selected);
  if (!opening) {
    blockedMessage.textContent = 'No single move makes room for this piece.';
    openingButton.hidden = true;
    return;
  }
  const blocker = pieceLabel(opening.id);
  blockedMessage.textContent = `Slide ${blocker} ${formatDirection(opening)} to free ${selected === TARGET_ID ? 'the target cube' : pieceLabel(selected)}.`;
  openingButton.textContent = `Select ${blocker}`;
});

function renderScore(won) {
  const targetElement = byId('move-target');
  targetElement.textContent = target ?? (targetWorker ? '…' : '—');
  targetElement.title = target ? 'Verified shortest solution' : targetWorker ? 'Checking the shortest solution' : 'Shortest solution unavailable';
  const bestScore = scoreRun(target, bestMoves);
  const best = byId('best-score');
  best.hidden = bestScore === null;
  if (bestScore !== null) best.textContent = `Best ${bestScore}/100 · ${bestMoves} ${bestMoves === 1 ? 'move' : 'moves'}`;
  if (!won) return;
  const score = scoreRun(target, moves.length);
  byId('win-score').hidden = score === null;
  if (score !== null) byId('win-score-value').textContent = score;
  const count = moves.length;
  byId('win-title').textContent = score === 100 ? 'Par crown' : 'Puzzle cleared';
  byId('win-icon').classList.toggle('is-crown', score === 100);
  byId('win-icon').innerHTML = score === 100 ? crownIcon : checkIcon;
  const goal = target != null ? ` · Par ${target}` : targetWorker ? ' · Checking par…' : '';
  byId('win-message').textContent = `${count} ${count === 1 ? 'move' : 'moves'}${goal}`;
}

function persistRun({ announce = true } = {}) {
  const saved = saveGame(gameKey, { moves, target, bestMoves });
  bestMoves = saved.bestMoves;
  if (announce || !saved.saved) {
    saveStatus.hidden = false;
    saveStatus.textContent = saved.saved ? 'Progress saved' : 'Progress kept in this tab';
  }
}

function verifyTarget() {
  if (target != null) return;
  let worker;
  try {
    worker = new Worker(new URL('./levels/move-target.worker.js', import.meta.url), { type: 'module' });
  } catch {
    return;
  }
  targetWorker = worker;
  const finish = value => {
    if (targetWorker !== worker) return;
    worker.terminate();
    targetWorker = null;
    if (Number.isSafeInteger(value) && value > 0) {
      target = value;
      persistRun({ announce: false });
    }
    renderScore(hasEscaped(board));
  };
  worker.addEventListener('message', ({ data }) => finish(data), { once: true });
  worker.addEventListener('error', () => finish(null), { once: true });
  worker.postMessage(initial);
}

function updateInterface() {
  const won = hasEscaped(board);
  byId('moves').textContent = String(history.length).padStart(2, '0');
  byId('face').textContent = board.exit.face;
  byId('undo').disabled = history.length === 0;
  byId('reset').disabled = history.length === 0;
  byId('win-overlay').hidden = !won;
  renderScore(won);
  pieceSelect.value = selected ?? '';
  const piece = board.pieces.find(item => item.id === selected);
  updateSwatch();
  hintButton.disabled = won || Boolean(hintWorker);
  const timelineEnd = moves.length + future.length;
  timeline.max = timelineEnd;
  timeline.value = moves.length;
  byId('timeline').hidden = timelineEnd === 0;
  byId('timeline-count').textContent = `${moves.length} / ${timelineEnd}`;
  byId('axis-controls').hidden = !piece || won;
  byId('locate-red').disabled = won;
  const movable = new Set(availableSlides(board).map(move => move.id));
  for (const [index, item] of board.pieces.entries()) {
    const text = pieceName(item);
    pieceSelect.options[index + 1].textContent = !won && !movable.has(item.id) ? `${text} · Blocked` : text;
  }
  for (const button of moveButtons) {
    button.disabled = !piece || !slideLimit(board, selected, Number(button.dataset.axis), Number(button.dataset.direction));
  }
  updateBlockedPanel(piece, movable, won);
  const help = byId('move-help');
  help.hidden = won;
  if (!piece) {
    help.textContent = `${movable.size} of ${board.pieces.length} pieces can move.`;
  } else if (!movable.has(selected)) {
    help.textContent = `${pieceLabel(selected)} is blocked. Move another block first.`;
  } else {
    const directions = moveButtons.filter(button => !button.disabled).map(button => button.textContent);
    help.textContent = `Can slide ${directions.join(' or ')}.`;
  }
}

function selectPiece(id) {
  if (moveHint && id !== moveHint.id) clearMoveHint();
  if (selected !== id) view.flash('');
  selected = id;
  view.select(id);
  updateInterface();
}

function loadPuzzle(nextSpec, preparedBoard) {
  const candidate = preparedBoard ?? buildPuzzle(nextSpec);
  view.cancelDrag();
  clearMoveHint();
  targetWorker?.terminate();
  targetWorker = null;
  saveStatus.hidden = true;
  spec = nextSpec;
  gameKey = writeSpec(spec);
  initial = candidate;
  const ranked = findSavedLevel(spec);
  const saved = loadGameSave(gameKey);
  target = ranked?.depth ?? saved.target;
  bestMoves = saved.bestMoves;
  ({ board, history, moves } = restoreMoves(initial, saved.moves));
  future = [];
  selected = null;
  seedInput.value = board.seed;
  pieceSelect.replaceChildren(new Option('Select a block', ''), ...board.pieces.map(piece => new Option(pieceName(piece), piece.id)));
  view.setBoard(board);
  verifyTarget();
  updateInterface();
  const note = byId('seed-note');
  const defaults = specDefaults(spec.version);
  const custom = Object.keys(defaults).some(key => spec.constraints[key] !== defaults[key]);
  if (spec.version === SLICE_VERSION) note.textContent = 'Sliced layout';
  else note.textContent = spec.version === 1 ? 'Classic layout' : 'Using custom generator settings';
  note.hidden = spec.version !== 1 && spec.version !== SLICE_VERSION && !custom;
  byId('lab-link').href = writeSpec({ ...spec, version: spec.version === 1 ? 2 : spec.version }, '/lab/');
  window.history.replaceState(null, '', gameKey);
}

function randomPuzzle() {
  const version = spec.version === 1 ? SLICE_VERSION : spec.version;
  if (version !== SLICE_VERSION) {
    loadPuzzle({ version, seed: newSeed(), constraints: spec.constraints });
    return;
  }
  const rankedRun = loadLevelRuns().find(run => run.batch.top.some(level => writeSpec(level) === gameKey));
  const cards = rankedRun?.batch.top ?? [];
  const current = cards.findIndex(level => writeSpec(level) === gameKey);
  if (current >= 0 && cards.length > 1) {
    loadPuzzle(cards[(current + 1) % cards.length]);
    return;
  }
  const constraints = spec.version === 1 ? specDefaults(version) : spec.constraints;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const next = { version, seed: newSeed(), constraints };
    const layout = previewPuzzle(next);
    if (layout.preflight.passed) {
      loadPuzzle(next, layout.board);
      return;
    }
  }
  const note = byId('seed-note');
  note.hidden = false;
  note.textContent = 'The new seeds failed the slice checks. Adjust the settings in the lab.';
}

function restart() {
  view.cancelDrag();
  clearMoveHint();
  board = initial;
  history.length = 0;
  moves.length = 0;
  future = [];
  persistRun();
  view.updateBoard(board);
  selectPiece(null);
  view.flash('');
}

function rewind(count) {
  if (count === moves.length || count < 0 || count > moves.length + future.length) return;
  view.cancelDrag();
  clearMoveHint();
  const sequence = [...moves, ...future];
  ({ board, history, moves } = restoreMoves(initial, sequence.slice(0, count)));
  future = sequence.slice(count);
  persistRun();
  view.updateBoard(board);
  updateInterface();
  view.flash('');
}

function clearMoveHint() {
  hintWorker?.terminate();
  hintWorker = null;
  moveHint = null;
  hintButton.textContent = 'Hint';
  hintButton.dataset.revealed = 'false';
  hintStatus.textContent = '';
  view.scene?.clearHint();
}

function askHint() {
  if (hasEscaped(board) || hintWorker) return;
  if (moveHint) {
    if (hintButton.dataset.revealed === 'true') {
      clearMoveHint();
      return;
    }
    view.scene?.showHint(moveHint);
    hintStatus.textContent = `Slide ${pieceLabel(moveHint.id)} ${formatDirection(moveHint)}.`;
    hintButton.textContent = 'Hide hint';
    hintButton.dataset.revealed = 'true';
    return;
  }
  try {
    hintWorker = new Worker(new URL('./puzzle/solver/solver.worker.js', import.meta.url), { type: 'module' });
  } catch {
    hintStatus.textContent = 'The hint solver could not start.';
    return;
  }
  const worker = hintWorker;
  hintButton.disabled = true;
  hintStatus.textContent = 'Looking for a move…';
  const finish = result => {
    if (hintWorker !== worker) return;
    worker.terminate();
    hintWorker = null;
    hintButton.disabled = false;
    moveHint = result?.path?.[0] ?? null;
    if (!moveHint) {
      hintStatus.textContent = result?.status === 'unsolvable'
        ? 'No route from here. Try undoing a move.'
        : 'No hint found in the search budget.';
      return;
    }
    selectPiece(moveHint.id);
    view.scene?.pulseHint(moveHint.id);
    hintStatus.textContent = `Try moving ${pieceLabel(moveHint.id)}.`;
    hintButton.textContent = 'Show direction';
  };
  worker.addEventListener('message', ({ data }) => finish(data.result), { once: true });
  worker.addEventListener('error', () => finish(null), { once: true });
  worker.postMessage({ board, budget: { ...SLICE_SOLVE_BUDGET, balanceFrontiers: true } });
}

function slide(id, axis, distance) {
  const moved = moveBlock(board, id, axis, distance);
  const piece = board.pieces.find(item => item.id === id);
  if (!moved) {
    if (piece) view.scene?.nudge(piece, axis, Math.sign(distance));
    playSound('blocked', piece);
    view.flash('That way is blocked');
    return;
  }
  clearMoveHint();
  future = [];
  const escaped = hasEscaped(moved);
  const impact = !escaped && Math.abs(distance) === slideLimit(board, id, axis, Math.sign(distance))
    ? { id, axis, distance } : null;
  history.push(board);
  moves.push({ id, axis, distance });
  view.flash('');
  board = moved;
  if (escaped) bestMoves = Math.min(bestMoves ?? Infinity, moves.length);
  persistRun();
  view.updateBoard(board, impact);
  playSound(escaped ? 'exit' : 'slide', piece);
  updateInterface();
  if (escaped) {
    byId('win-next').focus({ preventScroll: true });
  }
}

byId('seed-form').addEventListener('submit', event => {
  event.preventDefault();
  loadPuzzle({ ...spec, seed: normalizeSeed(seedInput.value, spec.seed) });
});
pieceSelect.addEventListener('change', () => {
  view.cancelDrag();
  selectPiece(pieceSelect.value || null);
});
byId('locate-red').addEventListener('click', () => {
  view.cancelDrag();
  selectPiece(TARGET_ID);
});
for (const button of moveButtons) {
  button.addEventListener('click', () => {
    view.cancelDrag();
    slide(selected, Number(button.dataset.axis), Number(button.dataset.direction));
  });
}
for (const id of ['shuffle', 'win-next']) byId(id).addEventListener('click', randomPuzzle);
for (const id of ['reset', 'win-replay']) byId(id).addEventListener('click', restart);
byId('undo').addEventListener('click', () => rewind(moves.length - 1));
timeline.addEventListener('input', () => rewind(timeline.valueAsNumber));
hintButton.addEventListener('click', askHint);
byId('help-open').addEventListener('click', () => byId('help').showModal());
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') view.cancelDrag();
  if (event.defaultPrevented || event.repeat || event.altKey || event.shiftKey
    || event.target.closest('input,select,textarea,dialog,[contenteditable]') || byId('help').open) return;
  const key = event.key.toLowerCase();
  if (key === 'z' || (key === 'backspace' && !event.ctrlKey && !event.metaKey)) {
    event.preventDefault();
    rewind(moves.length - 1);
  } else if (!event.ctrlKey && !event.metaKey) {
    if (key === 'q' || key === 'e') view.cycleCamera(key === 'q' ? -1 : 1);
    if (key === 'r' && hasEscaped(board)) restart();
    if (key === 'enter' && hasEscaped(board) && !event.target.closest('button,a')) randomPuzzle();
  }
});
const initialParams = new URLSearchParams(location.search);
const featured = initialParams.size === 0 ? loadLevelCollection().top[0] : null;
loadPuzzle(featured ?? readSpec(initialParams, { classicLinks: true }));
