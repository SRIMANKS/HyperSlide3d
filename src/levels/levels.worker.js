import { runSliceBatch } from '../puzzle/slices/batch.js';

self.addEventListener('message', ({ data }) => {
  try {
    const result = runSliceBatch({
      ...data,
      onProgress: snapshot => self.postMessage(snapshot),
    });
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
