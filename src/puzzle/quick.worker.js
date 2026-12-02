import { searchQuickPuzzle } from './quick-search.js';

self.addEventListener('message', ({ data }) => self.postMessage(searchQuickPuzzle(data.difficulty, data)));
