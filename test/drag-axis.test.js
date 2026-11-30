import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseDragAxis } from '../src/ui/drag-axis.js';

const projection = [{ x: 54, y: -26 }, { x: 0, y: -59 }, { x: 53, y: 18 }];
const positiveY = [{ negative: 0, positive: 0 }, { negative: 0, positive: 1 }, { negative: 0, positive: 0 }];

test('Auto follows a legal angled slide instead of a closer blocked axis', () => {
  assert.equal(chooseDragAxis(projection, [0, 1, 2], positiveY, 43, -47), 1);
});

test('dragging respects the selected plane and the sign of available moves', () => {
  assert.equal(chooseDragAxis(projection, [0, 2], positiveY, 43, -47), null);
  assert.equal(chooseDragAxis(projection, [0, 1, 2], positiveY, 0, 60), null);
  assert.equal(chooseDragAxis(projection, [0, 1, 2], positiveY, 60, 0), null);
});

test('among legal directions, the best screen alignment wins', () => {
  const both = [{ negative: 0, positive: 1 }, positiveY[1], positiveY[2]];
  assert.equal(chooseDragAxis(projection, [0, 1, 2], both, 43, -47), 0);
  assert.equal(chooseDragAxis(projection, [0, 1, 2], both, 0, -60), 1);
});
