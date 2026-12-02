const params = new URLSearchParams(location.search);
const puzzleParams = ['seed', 'v', 'minCells', 'maxCells', 'fill', 'scramble', 'shape', 'face', 'zones'];

if (puzzleParams.some(name => params.has(name))) import('./main.js');
else import('./home.js');
