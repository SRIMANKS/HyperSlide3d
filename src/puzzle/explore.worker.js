import { exploreCandidate } from './explore.js';

self.addEventListener('message', ({ data: { version, constraints, depthRange, prefix } }) => {
  const seen = new Set();
  let tested = 0;
  let candidates = [];
  let lastReport = performance.now();

  function explore() {
    try {
      const deadline = performance.now() + 65;
      do {
        tested += 1;
        const seed = `${prefix}-${tested.toString(36).toUpperCase()}`;
        const candidate = exploreCandidate({ version, constraints, seed }, depthRange, seen);
        if (candidate) candidates.push(candidate);
      } while (performance.now() < deadline);

      const now = performance.now();
      if (now - lastReport >= 240) {
        self.postMessage({ tested, candidates });
        candidates = [];
        lastReport = now;
      }
      setTimeout(explore, 20);
    } catch {
      self.postMessage({ error: true });
    }
  }
  explore();
}, { once: true });
