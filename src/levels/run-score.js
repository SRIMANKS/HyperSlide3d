import { hasEscaped, moveBlock } from '../puzzle/rules.js';

export function scoreRun(target, moves) {
  if (!Number.isInteger(target) || target < 1 || !Number.isInteger(moves) || moves < 1) return null;
  if (moves <= target) return 100;
  return Math.min(99, Math.round(100 * target / moves));
}

export function restoreMoves(initial, savedMoves) {
  let board = initial;
  const history = [];
  const moves = [];
  for (const move of savedMoves) {
    if (!move || typeof move.id !== 'string') break;
    const next = moveBlock(board, move.id, move.axis, move.distance);
    if (!next) break;
    history.push(board);
    moves.push({ id: move.id, axis: move.axis, distance: move.distance });
    board = next;
    if (hasEscaped(board)) break;
  }
  return { board, history, moves };
}

const prefix = 'blox-game-save-v1:';
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const memory = new Map();

export function loadGameSave(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(prefix + key));
    if (!memory.has(key) && saved?.version === 1) {
      return {
        moves: Array.isArray(saved.moves) ? saved.moves : [],
        target: positiveInteger(saved.target) ? saved.target : null,
        bestMoves: positiveInteger(saved.bestMoves) ? saved.bestMoves : null,
      };
    }
  } catch {
    // A damaged save can be replaced by the next legal move.
  }
  return memory.get(key) ?? { moves: [], target: null, bestMoves: null };
}

export function saveGame(key, data) {
  const previous = loadGameSave(key);
  const best = Math.min(previous.bestMoves ?? Infinity, data.bestMoves ?? Infinity);
  const saved = {
    version: 1,
    moves: [...data.moves],
    target: data.target ?? previous.target,
    bestMoves: Number.isFinite(best) ? best : null,
  };
  try {
    localStorage.setItem(prefix + key, JSON.stringify(saved));
    memory.delete(key);
    return { saved: true, bestMoves: saved.bestMoves };
  } catch {
    memory.set(key, saved);
    return { saved: false, bestMoves: saved.bestMoves };
  }
}
