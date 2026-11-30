import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodeArchive, encodeArchive, makeSavedRun } from '../src/levels/archive-format.js';
import { findSavedLevel, loadLevelRuns, saveLevelRuns } from '../src/levels/collection.js';
import { loadGameSave, restoreMoves, saveGame, scoreRun } from '../src/levels/run-score.js';
import { hasEscaped } from '../src/puzzle/rules.js';
import { writeSpec } from '../src/puzzle/spec.js';

const archived = decodeArchive(readFileSync(new URL('../saved-levels/CLEAR-24-top-three.json', import.meta.url), 'utf8'));
const [clearRun] = archived;
const [first] = clearRun.batch.top;

function useStorage(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const contents = new Map();
  let writesFail = false;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return contents.size; },
      key: index => [...contents.keys()][index] ?? null,
      getItem: key => contents.get(key) ?? null,
      setItem: (key, value) => {
        if (writesFail) throw new Error('Storage is full');
        contents.set(key, value);
      },
    },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return { refuseWrites: () => { writesFail = true; }, contents };
}

test('the CLEAR-24 file preserves the whole ranking and can be imported again', () => {
  assert.equal(first.seed, 'CLEAR-24');
  assert.equal(first.depth, 14);
  assert.equal(clearRun.batch.top.length, 3);
  assert.deepEqual(decodeArchive(encodeArchive(archived)), archived);
  assert.throws(() => makeSavedRun({ ...clearRun.batch, complete: false }, 'run'), /could not be saved/);
  const duplicates = { ...clearRun, batch: { complete: true, top: [first, first] } };
  assert.throws(() => decodeArchive(encodeArchive([duplicates])), /compatible/);
});

test('completed rankings accumulate and repeated imports leave saved runs intact', t => {
  const { contents } = useStorage(t);
  const oldLevel = { ...first, seed: 'TEST-OLDER', depth: 12 };
  const firstRun = makeSavedRun({ complete: true, top: [oldLevel] }, 'test-older', '2026-11-29T00:00:00.000Z');
  const secondRun = makeSavedRun({ complete: true, top: [first] }, 'test-newer', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(saveLevelRuns([firstRun, secondRun, firstRun]), { added: 2, temporary: 0 });
  assert.deepEqual(saveLevelRuns([secondRun]), { added: 0, temporary: 0 });
  contents.set('blox-ranked-run-v5:damaged', '{');
  assert.deepEqual(loadLevelRuns().slice(0, 2).map(run => run.id), ['test-newer', 'test-older']);
  assert.equal(findSavedLevel(oldLevel).depth, 12);
  assert.equal(findSavedLevel({ ...oldLevel, constraints: { ...oldLevel.constraints, fill: 80 } }), null);
});

test('an unavailable storage layer retains a ranking for export in the current tab', t => {
  const { refuseWrites } = useStorage(t);
  refuseWrites();
  const run = makeSavedRun({ complete: true, top: [first] }, 'temporary-test', '2026-11-29T00:00:00.000Z');
  assert.deepEqual(saveLevelRuns([run]), { added: 1, temporary: 1 });
  assert.ok(loadLevelRuns().some(item => item.id === run.id));
});

test('scoring rewards the shortest solution and progress restores only legal moves', () => {
  assert.equal(scoreRun(14, 14), 100);
  assert.equal(scoreRun(14, 18), 78);
  assert.equal(scoreRun(300, 301), 99);
  assert.equal(scoreRun(null, 15), null);
  const board = { pieces: [{ id: 'red', position: [0, 0, 0], size: [1, 1, 1] }], exit: { cell: [3, 0, 0], axis: 0, direction: 1 } };
  const move = { id: 'red', axis: 0, distance: 1 };
  const restored = restoreMoves(board, [move, { id: 'unknown', axis: 0, distance: 1 }, move]);
  assert.deepEqual(restored.board.pieces[0].position, [1, 0, 0]);
  assert.deepEqual(restored.history, [board]);
  assert.deepEqual(restored.moves, [move]);
  assert.ok(hasEscaped(restoreMoves(board, [move, { ...move, distance: 3 }]).board));
});

test('a retry saves a new position while preserving the best completed result', t => {
  useStorage(t);
  const key = writeSpec(first);
  const move = { id: 'red', axis: 0, distance: 1 };
  saveGame(key, { moves: [move], target: 14, bestMoves: 16 });
  saveGame(key, { moves: [], target: 14, bestMoves: 18 });
  assert.deepEqual(loadGameSave(key), { moves: [], target: 14, bestMoves: 16 });
  assert.equal(loadGameSave('/?seed=elsewhere&v=5').bestMoves, null);
});
