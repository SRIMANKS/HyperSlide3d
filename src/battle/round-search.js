import { searchQuickPuzzle } from '../puzzle/quick-search.js';
import { battleLevel } from './catalog.js';

export function searchBattleRound(difficulty, excludedSeeds, { maxMs = 2_600, seed } = {}) {
  const puzzle = searchQuickPuzzle(difficulty, { excludedSeeds, maxMs, seed });
  return puzzle ? battleLevel(difficulty, puzzle.seed, puzzle.depth) : null;
}
