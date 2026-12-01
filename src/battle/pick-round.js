export function pickBattleRound({ difficulty, fallback, excludedSeeds, signal }) {
  if (signal.aborted) return fallback;
  return new Promise(resolve => {
    let worker;
    try {
      worker = new Worker(new URL('./round.worker.js', import.meta.url), { type: 'module' });
    } catch {
      resolve(fallback);
      return;
    }
    function done(level) {
      clearTimeout(watchdog);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      resolve(level ?? fallback);
    }
    const abort = () => done(null);
    const watchdog = setTimeout(abort, 4_000);
    signal.addEventListener('abort', abort, { once: true });
    worker.addEventListener('error', abort, { once: true });
    worker.addEventListener('message', ({ data }) => done(data), { once: true });
    worker.postMessage({ difficulty, excludedSeeds });
  });
}
