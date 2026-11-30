import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignPieceColors, defaultPalette, palettes } from '../src/palettes.js';
import { availableSlides, moveBlock, TARGET_ID } from '../src/puzzle/rules.js';
import { generateSlicedLayout } from '../src/puzzle/slices/generator.js';

test('each block in CLEAR-24 has its own color, which follows it when it slides', () => {
  const { board } = generateSlicedLayout('CLEAR-24');
  const { id, axis, distance } = availableSlides(board, { allowExit: false })[0];
  const moved = moveBlock(board, id, axis, distance);
  assert.equal(defaultPalette, 'coast');
  for (const palette of Object.values(palettes)) {
    const colors = assignPieceColors(board.pieces, palette);
    assert.equal(colors.size, board.pieces.length, palette.name);
    assert.equal(new Set(colors.values()).size, board.pieces.length, palette.name);
    assert.equal(colors.get(TARGET_ID), palette.pieces.red, palette.name);
    assert.deepEqual(assignPieceColors(moved.pieces, palette), colors, palette.name);
  }
});

test('dense boards get a full set of shades with the target color reserved', () => {
  const pieces = [{ id: TARGET_ID, color: 'red' }, ...Array.from({ length: 63 }, (_, index) => ({
    id: `block-${index + 1}`, color: 'blue',
  }))];
  for (const palette of Object.values(palettes)) {
    const colors = assignPieceColors(pieces, palette);
    assert.equal(colors.size, pieces.length, palette.name);
    assert.equal(new Set(colors.values()).size, pieces.length, palette.name);
    assert.equal(colors.get(TARGET_ID), palette.pieces.red, palette.name);
  }
});
