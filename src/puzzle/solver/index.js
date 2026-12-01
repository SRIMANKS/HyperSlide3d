import { cellIndex } from '../grid.js';
import { compilePuzzle, concreteSlides, frozenDeadEnd, isExactUndo, moveAnchor, OUTSIDE, packPositions } from './model.js';
import { exitPatterns, matches, packPattern, predecessors } from './backward.js';
import { makeIntersectionIndex } from './search-index.js';

import { DEFAULT_SOLVE_BUDGET } from './budget.js';

export { DEFAULT_SOLVE_BUDGET } from './budget.js';

function budgetValue(value, fallback) {
  if (value === Infinity) return Infinity;
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function* successors(model, node) {
  for (const { slot, group, others, slide } of concreteSlides(model, node)) {
    const { from, to, axis, distance, mask } = slide;
    if (isExactUndo(node.move, from, to)) continue;
    yield {
      positions: moveAnchor(node.positions, group, slot, to),
      occupied: others | mask,
      parent: node,
      move: { from, to, axis, distance },
    };
  }
}

function stitchPath(board, forward, backward) {
  const moves = [];
  for (let node = forward; node.parent; node = node.parent) moves.push(node.move);
  moves.reverse();
  for (let node = backward; node; node = node.parent) moves.push(node.move);

  // Recover the real UI IDs by replaying the moves at their current anchors.
  const labels = new Map(board.pieces.map(piece => [cellIndex(piece.position), piece.id]));
  return moves.map(move => {
    const id = labels.get(move.from);
    labels.delete(move.from);
    if (move.to !== OUTSIDE) labels.set(move.to, id);
    return { id, ...move };
  });
}

export function solvePuzzle(board, budget = {}) {
  const started = performance.now();
  const maxNodes = budgetValue(budget.maxNodes, DEFAULT_SOLVE_BUDGET.maxNodes);
  const maxMs = budgetValue(budget.maxMs, DEFAULT_SOLVE_BUDGET.maxMs);
  const deadline = started + maxMs;
  const model = compilePuzzle(board);
  let nodesExpanded = 0;
  const search = budget.collectTrace ? { fromStart: [], fromExit: [], meeting: null } : null;
  let nextReport = started + 150;
  function layer(layers, depth) {
    if (!search) return null;
    return layers[depth] ??= { depth, found: 0, expanded: 0, pruned: 0 };
  }
  function solved(forward, backward) {
    if (search) search.meeting = { fromStart: forward.depth, fromExit: backward.depth };
    return result('solved', stitchPath(board, forward, backward));
  }
  const result = (status, path = [], budgetReason = null) => ({
    status,
    solvable: status === 'solved',
    moveCount: status === 'solved' ? path.length : null,
    path,
    nodesExpanded,
    elapsedMs: performance.now() - started,
    budgetReason,
    ...(search ? { search } : {}),
  });

  if (model.escaped) return result('solved');
  const start = { positions: model.positions, occupied: model.occupied, parent: null, move: null };
  const startLayer = layer(search?.fromStart, 0);
  if (startLayer) {
    start.depth = 0;
    startLayer.found = 1;
  }
  const index = makeIntersectionIndex(model);
  const forward = { frontier: [start], seen: new Set([packPositions(start.positions)]), depth: 0, layers: search?.fromStart };
  const backward = { frontier: [], seen: new Set(), depth: 1, layers: search?.fromExit };
  index.addConcrete(start);
  for (const root of exitPatterns(model)) {
    if (search) {
      root.depth = 1;
      layer(search.fromExit, 1).found += 1;
    }
    if (start.positions[0] === root.known[0][0] && matches(model, start, root)) {
      return solved(start, root);
    }
    backward.frontier.push(root);
    backward.seen.add(packPattern(model, root));
    index.addPattern(root);
  }
  if (frozenDeadEnd(model, start)) {
    if (startLayer) startLayer.pruned = 1;
    return result('unsolvable');
  }

  let forwardTurn = true;
  let comparisons = 0;
  while (forward.frontier.length && backward.frontier.length) {
    const side = forwardTurn ? forward : backward;
    const next = [];
    const currentLayer = layer(side.layers, side.depth);
    const childDepth = side.depth + 1;
    // Complete one distance layer at a time. With both earlier balls already
    // disjoint, the first overlap in this layer is at the shortest distance.
    for (const node of side.frontier) {
      if (nodesExpanded >= maxNodes) return result('budget', [], 'nodes');
      const now = performance.now();
      if (now >= deadline) return result('budget', [], 'time');
      if (search && budget.onProgress && now >= nextReport) {
        nextReport = now + 150;
        budget.onProgress({ search, nodesExpanded, elapsedMs: now - started });
      }
      nodesExpanded += 1;
      if (currentLayer) currentLayer.expanded += 1;
      const neighbors = forwardTurn ? successors(model, node) : predecessors(model, node);
      for (const child of neighbors) {
        if (performance.now() >= deadline) return result('budget', [], 'time');
        const key = forwardTurn ? packPositions(child.positions) : packPattern(model, child);
        if (side.seen.has(key)) continue;
        side.seen.add(key);
        const childLayer = layer(side.layers, childDepth);
        if (childLayer) {
          child.depth = childDepth;
          childLayer.found += 1;
        }
        const otherBuckets = forwardTurn ? index.patternBucketsFor(child) : [index.concreteFor(child)];
        for (const bucket of otherBuckets) {
          for (const other of bucket) {
            const concrete = forwardTurn ? child : other;
            const pattern = forwardTurn ? other : child;
            if (matches(model, concrete, pattern)) return solved(concrete, pattern);
            comparisons += 1;
            if ((comparisons & 255) === 0 && performance.now() >= deadline) return result('budget', [], 'time');
          }
        }
        if (forwardTurn && frozenDeadEnd(model, child)) {
          if (childLayer) childLayer.pruned += 1;
          continue;
        }
        if (forwardTurn) index.addConcrete(child);
        else index.addPattern(child);
        next.push(child);
      }
    }
    side.frontier = next;
    side.depth = childDepth;
    forwardTurn = budget.balanceFrontiers
      ? forward.frontier.length <= backward.frontier.length
      : !forwardTurn;
  }
  return result('unsolvable');
}
