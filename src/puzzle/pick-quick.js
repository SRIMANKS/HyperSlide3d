export function pickQuickPuzzle(difficulty, { signal, excludedSeeds = [] } = {}) {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    let worker;
    try {
      worker = new Worker(new URL('./quick.worker.js', import.meta.url), { type: 'module' });
    } catch {
      resolve(null);
      return;
    }
    function finish(level = null) {
      clearTimeout(watchdog);
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
      resolve(level);
    }
    const cancel = () => finish();
    const watchdog = setTimeout(cancel, 11_500);
    signal?.addEventListener('abort', cancel, { once: true });
    worker.addEventListener('error', cancel, { once: true });
    worker.addEventListener('message', ({ data }) => finish(data), { once: true });
    worker.postMessage({ difficulty, excludedSeeds });
  });
}
