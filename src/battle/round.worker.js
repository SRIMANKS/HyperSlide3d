import { searchBattleRound } from './round-search.js';

self.addEventListener('message', ({ data: { difficulty, excludedSeeds } }) => {
  self.postMessage(searchBattleRound(difficulty, excludedSeeds));
});
