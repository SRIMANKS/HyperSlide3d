import { parseArgs } from 'node:util';
import { generateLayout } from '../src/puzzle/generator.js';
import { DEFAULT_CONSTRAINTS, readSpec } from '../src/puzzle/spec.js';
import { solvePuzzle, DEFAULT_SOLVE_BUDGET } from '../src/puzzle/solver/index.js';

const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: '75' },
    'min-moves': { type: 'string', default: '8' },
    'max-nodes': { type: 'string', default: String(DEFAULT_SOLVE_BUDGET.maxNodes) },
    'max-ms': { type: 'string', default: String(DEFAULT_SOLVE_BUDGET.maxMs) },
    prefix: { type: 'string', default: 'BENCH-' },
    layout: { type: 'string' },
    json: { type: 'boolean' },
  },
});

function integer(key) {
  const value = Number(values[key]);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`--${key} must be a positive integer.`);
  return value;
}

const seeds = integer('seeds');
const minMoves = integer('min-moves');
const budget = { maxNodes: integer('max-nodes'), maxMs: integer('max-ms') };
const constraints = values.layout
  ? readSpec(new URL(values.layout, 'http://localhost').searchParams).constraints
  : DEFAULT_CONSTRAINTS;
const solutionsByLength = {};
const failures = { unsolvable: 0, budget: 0, tooEasy: 0 };
const acceptedSeeds = [];
let solved = 0;
let solvedMs = 0;
let totalMs = 0;
let nodesExpanded = 0;
for (let i = 1; i <= seeds; i += 1) {
  const seed = `${values.prefix}${i}`;
  const { board } = generateLayout(seed, constraints);
  const result = solvePuzzle(board, budget);
  totalMs += result.elapsedMs;
  nodesExpanded += result.nodesExpanded;
  if (!result.solvable) {
    failures[result.status] += 1;
    continue;
  }
  solved += 1;
  solvedMs += result.elapsedMs;
  const moves = result.moveCount;
  solutionsByLength[moves] = (solutionsByLength[moves] ?? 0) + 1;
  if (moves < minMoves) failures.tooEasy += 1;
  else acceptedSeeds.push({ seed, moves });
}

const summary = {
  seeds,
  minMoves,
  budget,
  constraints,
  solved,
  accepted: acceptedSeeds.length,
  acceptanceRate: acceptedSeeds.length / seeds,
  averageAttemptMs: totalMs / seeds,
  averageSolvedMs: solved ? solvedMs / solved : null,
  averageNodesExpanded: nodesExpanded / seeds,
  solutionsByLength,
  failures,
  acceptedSeeds,
};

if (values.json) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`Solved ${solved}/${seeds} seeds. Accepted ${summary.accepted}/${seeds} (${(summary.acceptanceRate * 100).toFixed(1)}%) at ≥ ${minMoves} moves.`);
  console.log(`Average attempt: ${summary.averageAttemptMs.toFixed(1)} ms. Average solved: ${summary.averageSolvedMs?.toFixed(1) ?? 'n/a'} ms. Average expansions: ${Math.round(summary.averageNodesExpanded)}.`);
  console.log('Moves → seed count:', solutionsByLength);
  console.log('Rejected:', failures);
  console.table(acceptedSeeds);
}
