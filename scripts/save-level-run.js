import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { encodeArchive, makeSavedRun } from '../src/levels/archive-format.js';

export function writeAtomic(path, content) {
  const destination = resolve(path);
  mkdirSync(dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, content, { flag: 'wx' });
    renameSync(temporary, destination);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function archiveRanking(batch, directory = 'saved-levels/runs') {
  const run = makeSavedRun(batch, randomUUID());
  const stamp = run.savedAt.replace(/[:.]/g, '-');
  const path = join(directory, `${stamp}-${run.id}.json`);
  writeAtomic(path, encodeArchive([run]));
  return path;
}
