import { TARGET_ID } from '../puzzle/rules.js';

const names = {
  [TARGET_ID]: 'Target cube',
  gate: 'Gate block',
  latch: 'Latch block',
  helper: 'Helper block',
  key: 'Key block',
  'start-lock': 'Start lock',
  'exit-lock': 'Exit lock',
};

export function pieceLabel(id) {
  return names[id] ?? `Block ${id.replace(/^block-/, '')}`;
}
