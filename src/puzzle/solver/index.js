import { cellIndex } from '../grid.js';
import { compilePuzzle, frozenDeadEnd, isExactUndo, moveAnchor, OUTSIDE, packPositions } from './model.js';
import { exitPatterns, matches, packPattern, predecessors } from './backward.js';
import { makeIntersectionIndex } from './search-index.js';

import { DEFAULT_SOLVE_BUDGET } from './budget.js';

export { DEFAULT_SOLVE_BUDGET } from './budget.js';

function budgetValue(value, fallback) {
  if (value === Infinity) return Infinity;
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function* successors(model, node) {
  for (const [slot, from] of node.positions.entries()) {
    const group = model.slotGroups[slot];
    const others = node.occupied ^ group.masks[from];
    for (const { to, axis, distance, swept, mask } of group.slides[from]) {
      if ((swept & others) || isExactUndo(node.move, from, to)) continue;
      yield {
        positions: moveAnchor(node.positions, group, slot, to),
        occupied: others | mask,
        parent: node,
        move: { from, to, axis, distance },
      };
    }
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
  const result = (status, path = [], budgetReason = null) => ({
    status,
    solvable: status === 'solved',
    moveCount: status === 'solved' ? path.length : null,
    path,
    nodesExpanded,
    elapsedMs: performance.now() - started,
    budgetReason,
  });

  if (model.escaped) return result('solved');
  const start = { positions: model.positions, occupied: model.occupied, parent: null, move: null };
  const index = makeIntersectionIndex(model);
  const forward = { frontier: [start], seen: new Set([packPositions(start.positions)]) };
  const backward = { frontier: [], seen: new Set() };
  index.addConcrete(start);
  for (const root of exitPatterns(model)) {
    if (start.positions[0] === root.known[0][0] && matches(model, start, root)) {
      return result('solved', stitchPath(board, start, root));
    }
    backward.frontier.push(root);
    backward.seen.add(packPattern(model, root));
    index.addPattern(root);
  }
  if (frozenDeadEnd(model, start)) return result('unsolvable');

  let forwardTurn = true;
  let comparisons = 0;
  while (forward.frontier.length && backward.frontier.length) {
    const side = forwardTurn ? forward : backward;
    const next = [];
    // Complete one distance layer at a time. With both earlier balls already
    // disjoint, the first overlap in this layer is at the shortest distance.
    for (const node of side.frontier) {
      if (nodesExpanded >= maxNodes) return result('budget', [], 'nodes');
      if (performance.now() >= deadline) return result('budget', [], 'time');
      nodesExpanded += 1;
      const neighbors = forwardTurn ? successors(model, node) : predecessors(model, node);
      for (const child of neighbors) {
        if (performance.now() >= deadline) return result('budget', [], 'time');
        const key = forwardTurn ? packPositions(child.positions) : packPattern(model, child);
        if (side.seen.has(key)) continue;
        side.seen.add(key);
        const otherBuckets = forwardTurn ? index.patternBucketsFor(child) : [index.concreteFor(child)];
        for (const bucket of otherBuckets) {
          for (const other of bucket) {
            const concrete = forwardTurn ? child : other;
            const pattern = forwardTurn ? other : child;
            if (matches(model, concrete, pattern)) return result('solved', stitchPath(board, concrete, pattern));
            comparisons += 1;
            if ((comparisons & 255) === 0 && performance.now() >= deadline) return result('budget', [], 'time');
          }
        }
        if (forwardTurn && frozenDeadEnd(model, child)) continue;
        if (forwardTurn) index.addConcrete(child);
        else index.addPattern(child);
        next.push(child);
      }
    }
    side.frontier = next;
    forwardTurn = budget.balanceFrontiers
      ? forward.frontier.length <= backward.frontier.length
      : !forwardTurn;
  }
  return result('unsolvable');
}
