import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalPuzzle } from '../src/puzzle/difficulty.js';
import { exploreCandidate } from '../src/puzzle/explore.js';
import { previewPuzzle } from '../src/puzzle/index.js';
import { readPuzzleLink, writePuzzleLink } from '../src/puzzle/share-link.js';
import { readSpec } from '../src/puzzle/spec.js';

test('Explore filters by the verified shortest solution and avoids duplicate layouts', () => {
  const spec = normalPuzzle('easy', 'EASY-00I');
  assert.equal(exploreCandidate(spec, { min: 11, max: 15 }), null);
  assert.equal(exploreCandidate(spec, { min: 1, max: 9 }), null);
  const seen = new Set();
  const candidate = exploreCandidate(spec, { min: 10, max: 10 }, seen);
  assert.equal(candidate?.depth, 10);
  assert.equal(candidate.face, previewPuzzle(spec).board.exit.face);
  assert.equal(exploreCandidate(spec, { min: 10, max: 10 }, seen), null);
});

test('links open the same starting board with all three Lab strategies and expose only the puzzle spec', () => {
  const entries = [
    new URLSearchParams('seed=BLOX-02&v=2&fill=72&face=Top'),
    new URLSearchParams('seed=CLEAR-24&v=5'),
    new URLSearchParams('seed=EASY-00I&v=6&scramble=15'),
  ];
  assert.equal(readPuzzleLink(new URLSearchParams()), null);
  assert.equal(readPuzzleLink(new URLSearchParams('seed=BLOX-02&v=9')), null);
  for (const entry of entries) {
    const spec = readSpec(entry);
    const url = new URL(writePuzzleLink({ ...spec, depth: 10, solution: ['private'] }), 'https://example.test');
    assert.equal(url.pathname, '/puzzle/');
    assert.equal(url.searchParams.has('depth'), false);
    assert.equal(url.searchParams.has('solution'), false);
    const linked = readPuzzleLink(url.searchParams);
    assert.deepEqual(linked, spec);
    assert.deepEqual(previewPuzzle(linked).board, previewPuzzle(spec).board);
  }
});
