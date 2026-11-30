export const CHAMBER_BUDGET = Object.freeze({ maxNodes: 30_000, maxMs: 5_000 });

export const REJECTION_LABELS = {
  trivial: 'Too few meaningful moves or blocks',
  'empty-fluff': 'Too many long glides through initially empty cells',
  timeout: 'Search budget reached',
  unsolvable: 'No route to the exit',
};
