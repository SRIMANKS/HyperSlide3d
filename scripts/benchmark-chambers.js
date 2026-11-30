import { parseArgs } from 'node:util';
import { generateChamberLayout } from '../src/puzzle/chambers/generator.js';
import { CHAMBER_BUDGET } from '../src/puzzle/chambers/policy.js';
import { validateLevel } from '../src/puzzle/chambers/validation.js';

const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: '200' },
    prefix: { type: 'string', default: 'CHAMBER-' },
    'max-nodes': { type: 'string', default: String(CHAMBER_BUDGET.maxNodes) },
    'max-ms': { type: 'string', default: String(CHAMBER_BUDGET.maxMs) },
    'min-moves': { type: 'string', default: '4' },
    'min-blocks': { type: 'string', default: '3' },
    'max-glide-ratio': { type: 'string', default: '0.5' },
    layout: { type: 'string' },
    json: { type: 'boolean' },
  },
});

function positiveInteger(name) {
  const value = Number(values[name]);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer.`);
  return value;
}

const total = positiveInteger('seeds');
const policy = {
  maxNodes: positiveInteger('max-nodes'),
  maxMs: positiveInteger('max-ms'),
  minMacroMoves: positiveInteger('min-moves'),
  minDistinctBlocks: positiveInteger('min-blocks'),
  maxGlideRatio: Number(values['max-glide-ratio']),
};
if (!(policy.maxGlideRatio > 0 && policy.maxGlideRatio <= 1)) {
  throw new Error('--max-glide-ratio must be greater than zero and at most one.');
}
const constraints = values.layout
  ? Object.fromEntries(new URL(values.layout, 'http://localhost').searchParams)
  : undefined;
const rejected = { trivial: 0, 'empty-fluff': 0, timeout: 0, unsolvable: 0 };
const tiers = { Easy: 0, Medium: 0, Hard: 0 };
const solutionLengths = {};
const budgetReasons = { nodes: 0, time: 0 };
const acceptedSeeds = [];
let solved = 0;
let generationMs = 0;
let solveMs = 0;
let validationMs = 0;
let maxSolveMs = 0;
let maxNodesExpanded = 0;
for (let index = 1; index <= total; index += 1) {
  const seed = `${values.prefix}${index}`;
  const started = performance.now();
  const { board } = generateChamberLayout(seed, constraints);
  const generated = performance.now();
  const { accepted, reason, tier, metrics, solution } = validateLevel(board, policy);
  generationMs += generated - started;
  validationMs += performance.now() - generated;
  solveMs += solution.elapsedMs;
  maxSolveMs = Math.max(maxSolveMs, solution.elapsedMs);
  maxNodesExpanded = Math.max(maxNodesExpanded, solution.nodesExpanded);
  if (solution.solvable) {
    solved += 1;
    const moves = solution.moveCount;
    solutionLengths[moves] = (solutionLengths[moves] ?? 0) + 1;
  }
  if (accepted) {
    tiers[tier] += 1;
    acceptedSeeds.push({ seed, tier, moves: metrics.macroMoves });
  } else {
    rejected[reason] += 1;
    if (reason === 'timeout') budgetReasons[solution.budgetReason] += 1;
  }
}

const percent = count => 100 * count / total;
const summary = {
  totalGenerated: total,
  policy,
  solved,
  solvablePercent: percent(solved),
  accepted: acceptedSeeds.length,
  acceptedPercent: percent(acceptedSeeds.length),
  rejected,
  rejectedPercent: Object.fromEntries(Object.entries(rejected).map(([reason, count]) => [reason, percent(count)])),
  budgetReasons,
  averageGenerationMs: generationMs / total,
  averageSolveMs: solveMs / total,
  averageGenerationAndValidationMs: (generationMs + validationMs) / total,
  maxSolveMs,
  maxNodesExpanded,
  tiers,
  solutionLengths,
};
if (values.json) {
  console.log(JSON.stringify({ ...summary, acceptedSeeds }, null, 2));
} else {
  console.log(`Generated ${total}. Solvable ${solved} (${summary.solvablePercent.toFixed(1)}%). Accepted ${summary.accepted} (${summary.acceptedPercent.toFixed(1)}%).`);
  console.log('Rejected (%):', summary.rejectedPercent);
  console.log('Rejected by budget:', budgetReasons);
  console.log(`Average generation ${summary.averageGenerationMs.toFixed(2)} ms. Solve ${summary.averageSolveMs.toFixed(2)} ms. Generation + validation ${summary.averageGenerationAndValidationMs.toFixed(2)} ms.`);
  console.log(`Slowest solve ${maxSolveMs.toFixed(2)} ms. Largest search ${maxNodesExpanded} states.`);
  console.log('Tiers:', tiers);
  console.log('Shortest moves → seed count:', solutionLengths);
}
