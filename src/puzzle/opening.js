import { availableSlides, moveBlock, slideLimit } from './rules.js';

export function findOpeningMove(board, blockedId) {
  const moves = availableSlides(board);
  if (!board.pieces.some(piece => piece.id === blockedId) || moves.some(move => move.id === blockedId)) return null;

  for (const move of moves) {
    const next = moveBlock(board, move.id, move.axis, move.distance);
    for (const axis of [0, 1, 2]) {
      for (const direction of [-1, 1]) {
        if (slideLimit(next, blockedId, axis, direction)) return move;
      }
    }
  }
  return null;
}
