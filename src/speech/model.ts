/** Fetches the speech model once and keeps it. This is the only thing pointsay ever asks the internet for. */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { MODELS, type ModelName } from './models.js';

export function modelDirectory(): string {
  if (process.env.POINTSAY_MODELS) return process.env.POINTSAY_MODELS;
  const cache = process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache');
  return join(cache, 'pointsay');
}

/** @returns the name of the model below `directory` */
export async function fetchModel(name: ModelName, directory: string, onProgress: (loaded: number, total: number) => void): Promise<string> {
  const { repository, revision, files } = MODELS[name];
  const folder = `${repository}-${revision.slice(0, 8)}`;
  const host = (process.env.HF_ENDPOINT ?? 'https://huggingface.co').replace(/\/$/, '');
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let loaded = 0;

  const missing = [];
  for (const file of files) {
    const path = join(directory, folder, file.path);
    const size = await stat(path).then(found => found.size, () => -1);
    if (size === file.size) loaded += size;
    else missing.push({ ...file, target: path });
  }
  if (!missing.length) return folder;
  onProgress(loaded, total);

  await Promise.all(
    missing.map(async ({ path, target, sha256 }) => {
      const url = `${host}/${repository}/resolve/${revision}/${path}`;
      const response = await fetch(url).catch(error => {
        throw new Error(`Could not reach ${host} (${error.cause?.code ?? error.message})`);
      });
      if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}`);
      await mkdir(dirname(target), { recursive: true });
      const partial = `${target}.${process.pid}.part`;
      const hash = createHash('sha256');
      const count = new Transform({
        transform(chunk, _encoding, done) {
          hash.update(chunk);
          loaded += chunk.length;
          onProgress(Math.min(loaded, total), total);
          done(null, chunk);
        },
      });
      try {
        await pipeline(Readable.fromWeb(response.body as any), count, createWriteStream(partial));
        if (hash.digest('hex') !== sha256) throw new Error(`${path} is not the file that was expected`);
        await rename(partial, target);
      } finally {
        await rm(partial, { force: true });
      }
    }),
  );
  return folder;
}
