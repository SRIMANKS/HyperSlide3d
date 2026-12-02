import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import { subscribePreferences } from './preferences.js';
import { findSavedLevel, loadLevelRuns } from './levels/collection.js';
import { loadGameSave, restoreMoves, saveGame, scoreRun } from './levels/run-score.js';
import { difficultyLabel, DIFFICULTIES, rankedDifficulty } from './puzzle/difficulty.js';
import { pickQuickPuzzle } from './puzzle/pick-quick.js';
import { buildPuzzle, previewPuzzle } from './puzzle/index.js';
import { availableSlides, hasEscaped, moveBlock, slideLimit, TARGET_ID } from './puzzle/rules.js';
import { DEEP_SLICE_VERSION, readSpec, writeSpec } from './puzzle/spec.js';
import { BoardView } from './ui/board-view.js';
import { pieceLabel } from './ui/piece-label.js';
import { gameMarkup, winMarkup } from './ui/game-markup.js';
import { icon } from './ui/icons.js';
import { playPuzzleSound } from './ui/puzzle-audio.js';

document.querySelector('#app').innerHTML = gameMarkup;

const byId = id => document.getElementById(id);
const initialParams = new URLSearchParams(location.search);
let quickTier = Object.hasOwn(DIFFICULTIES, initialParams.get('quick')) ? initialParams.get('quick') : '';
let soloSearch;
const recentSeeds = [];
const pieceSelect = byId('piece');
const moveButtons = [...document.querySelectorAll('[data-axis]')];
let history = [];
let moves = [];
let future = [];
let palette;
let sound;
const view = new BoardView(byId('board'), {
  overlay: winMarkup, canSlide: () => !soloSearch, onSelect: selectPiece, onSlide: slide, onInvalid: piece => playSound('blocked', piece),
});
let board;
let initial;
let selected = null;
let target = null;
let bestMoves = null;
let gameKey;
let targetWorker;
const saveStatus = byId('game-save-status');
const blockedPanel = byId('board-blocked');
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
  const color = piece && (view.scene?.pieceColors.get(piece.id) ?? palette.pieces[piece.color]);
  byId('piece-swatch').style.setProperty('--piece-color', color ?? 'transparent');
}

function pieceName(piece) {
  if (piece.id === TARGET_ID) return 'Target cube';
  return `${pieceLabel(piece.id)} (${piece.size.join(' × ')})`;
}

function renderScore(won) {
  const targetElement = byId('move-target');
  const checking = target == null && Boolean(targetWorker);
  const value = byId('move-target-value');
  value.textContent = target ?? '—';
  value.hidden = checking;
  byId('par-loader').hidden = !checking;
  byId('par-status').hidden = !checking;
  const tier = rankedDifficulty(target) || quickTier;
  document.documentElement.dataset.difficulty = tier;
  byId('game-difficulty').hidden = !tier;
  byId('game-difficulty').textContent = difficultyLabel(tier);
  targetElement.title = target ? 'Verified shortest solution' : checking ? 'Checking the shortest solution' : 'Shortest solution unavailable';
  const bestScore = scoreRun(target, bestMoves);
  const best = byId('best-score');
  best.hidden = bestScore === null;
  if (bestScore !== null) best.textContent = `Best ${bestScore}/100 in ${bestMoves} ${bestMoves === 1 ? 'move' : 'moves'}`;
  if (!won) return;
  const score = scoreRun(target, moves.length);
  byId('win-score').hidden = score === null;
  if (score !== null) byId('win-score-value').textContent = score;
  const count = moves.length;
  byId('win-title').textContent = score === 100 ? 'Par crown' : 'Puzzle cleared';
  byId('win-icon').classList.toggle('is-crown', score === 100);
  byId('win-icon').innerHTML = score === 100 ? crownIcon : checkIcon;
  const goal = target != null ? ` (par ${target})` : targetWorker ? ' (checking par…)' : '';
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
  byId('undo').disabled = history.length === 0;
  byId('reset').disabled = history.length === 0;
  byId('win-overlay').hidden = !won;
  renderScore(won);
  pieceSelect.value = selected ?? '';
  const piece = board.pieces.find(item => item.id === selected);
  updateSwatch();
  const timelineEnd = moves.length + future.length;
  timeline.max = timelineEnd;
  timeline.value = moves.length;
  byId('timeline').hidden = timelineEnd === 0;
  byId('timeline-count').textContent = `${moves.length} / ${timelineEnd}`;
  byId('locate-red').disabled = won;
  const movable = new Set(availableSlides(board).map(move => move.id));
  const canMove = movable.has(selected);
  const blocked = piece && !won && !canMove;
  byId('axis-controls').hidden = !canMove;
  blockedPanel.hidden = !blocked;
  if (blocked) {
    const message = `${pieceLabel(piece.id)} has no room to slide.`;
    if (blockedPanel.textContent !== message) blockedPanel.textContent = message;
  }
  for (const [index, item] of board.pieces.entries()) {
    const text = pieceName(item);
    pieceSelect.options[index + 1].textContent = !won && !movable.has(item.id) ? `${text}, blocked` : text;
  }
  for (const button of moveButtons) {
    button.disabled = !piece || !slideLimit(board, selected, Number(button.dataset.axis), Number(button.dataset.direction));
  }
  const help = byId('move-help');
  help.hidden = won;
  if (!piece) {
    help.textContent = `${movable.size} of ${board.pieces.length} pieces can move.`;
  } else if (!canMove) {
    help.textContent = `${pieceLabel(selected)} is blocked. Move another block first.`;
  } else {
    const directions = moveButtons.filter(button => !button.disabled).map(button => button.textContent);
    help.textContent = `Can slide ${directions.join(' or ')}.`;
  }
}

function selectPiece(id, options) {
  if (selected !== id) view.flash('');
  selected = id;
  view.select(id, options);
  updateInterface();
}

function loadPuzzle(nextSpec) {
  const deep = nextSpec.version === DEEP_SLICE_VERSION;
  const layout = deep ? previewPuzzle(nextSpec) : null;
  if (deep && !layout.preflight.passed) {
    if (!initial) {
      quickTier = '';
      loadPuzzle(readSpec(new URLSearchParams()));
    }
    const note = byId('seed-note');
    note.hidden = false;
    note.textContent = 'That puzzle could not be loaded. Choose a level or start a new Quick Play puzzle.';
    return;
  }
  const candidate = layout?.board ?? buildPuzzle(nextSpec);
  view.cancelDrag();
  targetWorker?.terminate();
  targetWorker = null;
  saveStatus.hidden = true;
  gameKey = writeSpec(nextSpec);
  initial = candidate;
  const ranked = findSavedLevel(nextSpec);
  byId('shuffle').textContent = quickTier ? 'New puzzle' : ranked ? 'Next level' : 'Play menu';
  byId('win-next').textContent = quickTier ? 'Next puzzle' : ranked ? 'Next level' : 'Play menu';
  const saved = loadGameSave(gameKey);
  target = layout?.depth ?? ranked?.depth ?? saved.target;
  bestMoves = saved.bestMoves;
  ({ board, history, moves } = restoreMoves(initial, saved.moves));
  future = [];
  selected = null;
  if (quickTier) recentSeeds.push(board.seed);
  pieceSelect.replaceChildren(new Option('Select a block', ''), ...board.pieces.map(piece => new Option(pieceName(piece), piece.id)));
  view.setBoard(board, { animateEntrance: true });
  verifyTarget();
  updateInterface();
  byId('seed-note').hidden = true;
  window.history.replaceState(null, '', quickTier ? `${gameKey}&quick=${quickTier}` : gameKey);
}

function setGenerating(busy) {
  byId('game-generating').hidden = !busy;
  byId('shuffle').disabled = busy;
  byId('win-next').disabled = busy;
}

async function nextPuzzle(event) {
  if (soloSearch) return;
  if (!quickTier) {
    const run = loadLevelRuns().find(candidate => candidate.batch.top.some(level => writeSpec(level) === gameKey));
    const cards = run?.batch.top ?? [];
    const current = cards.findIndex(level => writeSpec(level) === gameKey);
    if (current >= 0 && cards.length > 1) loadPuzzle(cards[(current + 1) % cards.length]);
    else location.assign(run ? '/levels/' : '/');
    return;
  }
  const pending = new AbortController();
  const trigger = event?.currentTarget;
  soloSearch = pending;
  view.cancelDrag();
  setGenerating(true);
  byId('game-cancel-search').focus({ preventScroll: true });
  const level = await pickQuickPuzzle(quickTier, { signal: pending.signal, excludedSeeds: recentSeeds });
  if (soloSearch !== pending) return;
  soloSearch = null;
  setGenerating(false);
  if (level) {
    loadPuzzle(level);
    view.scene?.canvas.focus({ preventScroll: true });
  } else {
    const note = byId('seed-note');
    note.textContent = 'A puzzle wasn’t found. Try New puzzle again.';
    note.hidden = false;
    trigger?.focus({ preventScroll: true });
  }
}

function restart() {
  view.cancelDrag();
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
  const sequence = [...moves, ...future];
  ({ board, history, moves } = restoreMoves(initial, sequence.slice(0, count)));
  future = sequence.slice(count);
  persistRun();
  view.updateBoard(board);
  updateInterface();
  view.flash('');
}

function slide(id, axis, distance) {
  if (soloSearch) return;
  const moved = moveBlock(board, id, axis, distance);
  const piece = board.pieces.find(item => item.id === id);
  if (!moved) {
    if (piece) view.scene?.nudge(piece, axis, Math.sign(distance));
    playSound('blocked', piece);
    view.flash('That way is blocked');
    return;
  }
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

byId('game-cancel-search').addEventListener('click', () => {
  soloSearch?.abort();
  soloSearch = null;
  setGenerating(false);
  (hasEscaped(board) ? byId('win-next') : byId('shuffle')).focus({ preventScroll: true });
});
pieceSelect.addEventListener('change', () => {
  view.cancelDrag();
  selectPiece(pieceSelect.value || null);
});
byId('locate-red').addEventListener('click', () => {
  view.cancelDrag();
  selectPiece(TARGET_ID, { reveal: true });
});
for (const button of moveButtons) {
  button.addEventListener('click', () => {
    view.cancelDrag();
    slide(selected, Number(button.dataset.axis), Number(button.dataset.direction));
  });
}
for (const id of ['shuffle', 'win-next']) byId(id).addEventListener('click', nextPuzzle);
for (const id of ['reset', 'win-replay']) byId(id).addEventListener('click', restart);
byId('undo').addEventListener('click', () => rewind(moves.length - 1));
timeline.addEventListener('input', () => rewind(timeline.valueAsNumber));
byId('help-open').addEventListener('click', () => byId('help').showModal());
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') view.cancelDrag();
  if (event.defaultPrevented || event.repeat || event.altKey || event.shiftKey
    || event.target.closest('input,select,textarea,dialog,[contenteditable]') || soloSearch || byId('help').open) return;
  const key = event.key.toLowerCase();
  if (key === 'z' || (key === 'backspace' && !event.ctrlKey && !event.metaKey)) {
    event.preventDefault();
    rewind(moves.length - 1);
  } else if (!event.ctrlKey && !event.metaKey) {
    if (key === 'q' || key === 'e') view.cycleCamera(key === 'q' ? -1 : 1);
    if (key === 'r' && hasEscaped(board)) restart();
    if (key === 'enter' && hasEscaped(board) && !event.target.closest('button,a')) nextPuzzle();
  }
});
loadPuzzle(readSpec(initialParams, { classicLinks: true }));
