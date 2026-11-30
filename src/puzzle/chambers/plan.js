import { cellIndex } from '../grid.js';
import { TARGET_ID } from '../rules.js';

function block(id, position, size, color) {
  return { id, position, size, color };
}

export function planChambers(random, requestedZones) {
  const seededZones = random() < 0.5 ? 2 : 3;
  const zones = requestedZones || seededZones;
  const doorwayWidth = random() < 0.45 ? 2 : 1;
  const helpers = random() < 0.62 ? 2 : 1;
  const startGate = random() < 0.55;
  const exitGate = random() < 0.58 || (helpers === 1 && !startGate);
  const exitX = zones === 3 || exitGate ? 3 : (random() < 0.4 ? 1 : 2);
  const exitY = exitGate ? (random() < 0.7 ? 0 : 1) : (random() < 0.54 ? 2 : 1);
  let startX = random() < 0.5 ? 2 : 3;
  if (startX === exitX && exitY === 0) startX = startX === 2 ? 3 : 2;
  const exit = [exitX, exitY, 3];
  const open = new Set();
  const carve = (x, y, z) => open.add(cellIndex([x, y, z]));

  // Start zone: a bent approach, with a separate rear pocket for distractors.
  for (let x = 0; x < 4; x += 1) {
    carve(x, 0, 0);
    carve(x, 2, 0);
    carve(x, 3, 0);
  }
  carve(1, 1, 0);

  // The primary spans the mouth of the corridor. Its parking lane is
  // occupied by a helper whose own pocket can be occupied by a second key.
  for (let x = 0; x < 4; x += 1) carve(x, 1, 1);
  for (const x of [2, 3]) {
    carve(x, 2, 1);
    if (helpers === 2 || random() < 0.75) carve(x, 3, 1);
  }
  carve(1, 1, 2);
  if (doorwayWidth === 2) carve(0, 1, 2);

  // The optional transverse divider splits the final layer into a transit
  // chamber and an exit chamber. Its sole doorway is at (2, 1, 3).
  for (let x = 1; x <= exitX; x += 1) carve(x, 1, 3);
  carve(...exit);
  for (const x of [0, 1, 3]) {
    for (const y of [2, 3]) carve(x, y, 3);
  }
  if (zones === 2) {
    carve(2, 3, 3);
    if (random() < 0.5) carve(2, 2, 3);
  }
  if (exitGate) carve(3, 0, 3);

  const pieces = [
    block(TARGET_ID, [startX, 0, 0], [1, 1, 1], 'red'),
    block('gate', [0, 1, 1], [2, 1, 1], 'ink'),
    block('helper', [2, 1, 1], [2, 1, 1], 'iris'),
  ];
  const witness = [];
  const slide = (id, axis, distance) => {
    if (distance !== 0) witness.push({ id, axis, distance });
  };
  if (helpers === 2) {
    pieces.push(block('key', [2, 2, 1], [2, 1, 1], 'sky'));
    slide('key', 1, 1);
  }
  if (startGate) {
    pieces.push(block('start-lock', [1, 0, 0], [1, 1, 1], 'blue'));
    slide('start-lock', 0, -1);
  }
  if (exitGate) {
    pieces.push(block('exit-lock', [3, 0, 3], [1, 2, 1], 'blue'));
    slide('exit-lock', 1, 2);
  }
  slide('helper', 1, 1);
  slide('gate', 0, 2);
  slide(TARGET_ID, 0, 1 - startX);
  slide(TARGET_ID, 1, 1);
  slide(TARGET_ID, 2, 3);
  slide(TARGET_ID, 0, exitX - 1);
  slide(TARGET_ID, 1, exitY - 1);
  slide(TARGET_ID, 2, 1);

  return { zones, doorwayWidth, helpers, exit, open, pieces, witness };
}
