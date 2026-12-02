import { restoreMoves } from './levels/run-score.js';
import { boardAppearance, subscribePreferences } from './preferences.js';
import { normalPuzzle } from './puzzle/difficulty.js';
import { buildPuzzle } from './puzzle/index.js';
import { hasEscaped } from './puzzle/rules.js';
import { solvePuzzle } from './puzzle/solver/index.js';
import { PuzzleScene } from './scene.js';

const OPENING_PAUSE_MS = 1_000;
const MOVE_INTERVAL_MS = 640;
const RESULT_PAUSE_MS = 1_600;

export function mountHomeDemo({ container, loading, toggle }) {
  const scene = new PuzzleScene(container);
  scene.canvas.removeAttribute('tabindex');
  const initial = buildPuzzle(normalPuzzle('easy', 'EASY-00I'));
  const solution = solvePuzzle(initial, { balanceFrontiers: true });
  const { board, history } = restoreMoves(initial, solution.path);
  const frames = hasEscaped(board) ? [...history, board] : [initial];
  let step = 0;
  let visible = false;
  let paused = false;
  let reducedMotion;
  let timer;

  function canPlay() {
    return frames.length > 1 && !paused && !reducedMotion && visible && !document.hidden;
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (canPlay()) timer = setTimeout(advance, delay);
  }

  function advance() {
    if (!canPlay()) return;
    if (step === frames.length - 1) {
      step = 0;
      scene.setBoard(initial, { animateEntrance: true });
      schedule(OPENING_PAUSE_MS);
      return;
    }
    step += 1;
    scene.updateBoard(frames[step]);
    schedule(step === frames.length - 1 ? RESULT_PAUSE_MS : MOVE_INTERVAL_MS);
  }

  function updateToggle() {
    toggle.hidden = reducedMotion || frames.length < 2;
    toggle.toggleAttribute('data-paused', paused);
    toggle.setAttribute('aria-label', paused ? 'Play cube preview' : 'Pause cube preview');
  }

  subscribePreferences((preferences, palette) => {
    const appearance = boardAppearance(preferences, palette);
    const changed = reducedMotion !== appearance.reducedMotion;
    reducedMotion = appearance.reducedMotion;
    scene.setDisplay(appearance);
    if (changed) {
      updateToggle();
      schedule(OPENING_PAUSE_MS);
    }
  });
  scene.setBoard(initial);
  loading.hidden = true;

  toggle.addEventListener('click', () => {
    paused = !paused;
    updateToggle();
    schedule(MOVE_INTERVAL_MS);
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule(OPENING_PAUSE_MS);
  }, { threshold: 0.15 }).observe(container);
  document.addEventListener('visibilitychange', () => schedule(OPENING_PAUSE_MS));
}
