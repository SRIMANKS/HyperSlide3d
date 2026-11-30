import { CELL_COUNT } from '../grid.js';

function anchorKey(group, cell) {
  return group * CELL_COUNT + cell;
}

function append(map, key, value) {
  if (map.has(key)) map.get(key).push(value);
  else map.set(key, [value]);
}

function buckets() {
  return Array.from({ length: CELL_COUNT }, () => ({ general: [], byAnchor: new Map() }));
}

function* knownKeys(pattern) {
  for (let group = 1; group < pattern.known.length; group += 1) {
    for (const cell of pattern.known[group]) yield anchorKey(group, cell);
  }
}

function* concreteKeys(model, node) {
  for (let slot = 1; slot < node.positions.length; slot += 1) {
    yield anchorKey(model.slotGroups[slot].index, node.positions[slot]);
  }
}

export function makeIntersectionIndex(model) {
  const concrete = buckets();
  const patterns = buckets();

  return {
    addConcrete(node) {
      const bucket = concrete[node.positions[0]];
      bucket.general.push(node);
      for (const key of concreteKeys(model, node)) append(bucket.byAnchor, key, node);
    },
    addPattern(node) {
      const bucket = patterns[node.known[0][0]];
      // A pattern with tracked blocks only needs one anchor index. Every
      // match must possess that anchor, and is consulted there exactly once.
      const key = knownKeys(node).next().value;
      if (key === undefined) bucket.general.push(node);
      else append(bucket.byAnchor, key, node);
    },
    *patternBucketsFor(node) {
      const bucket = patterns[node.positions[0]];
      if (bucket.general.length) yield bucket.general;
      for (const key of concreteKeys(model, node)) {
        const candidates = bucket.byAnchor.get(key);
        if (candidates) yield candidates;
      }
    },
    concreteFor(pattern) {
      const bucket = concrete[pattern.known[0][0]];
      let candidates = bucket.general;
      for (const key of knownKeys(pattern)) {
        const require = bucket.byAnchor.get(key);
        if (!require) return [];
        if (require.length < candidates.length) candidates = require;
      }
      return candidates;
    },
  };
}
