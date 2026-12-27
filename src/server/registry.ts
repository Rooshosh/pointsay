/** Lets `pointsay mcp` find the pointsay that runs in another terminal, and its key. Readable by this user only. */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Running {
  url: string;
  target: string;
  key: string;
  folder: string;
  pid: number;
  version: string;
  /** In milliseconds since 1970. */
  started: number;
}

const directory = () => process.env.POINTSAY_HOME ?? join(homedir(), '.pointsay');

/** @returns how to take it back */
export async function announce(running: Running): Promise<() => Promise<void>> {
  const file = join(directory(), `${running.pid}.json`);
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(running), { mode: 0o600 });
  return () => rm(file, { force: true });
}

/** @returns the newest first */
export async function findRunning(): Promise<Running[]> {
  const names = await readdir(directory()).catch(() => []);
  const found: Running[] = [];
  for (const name of names.filter(name => name.endsWith('.json'))) {
    const file = join(directory(), name);
    try {
      const running: Running = JSON.parse(await readFile(file, 'utf8'));
      if (isAlive(running.pid)) found.push(running);
      else await rm(file, { force: true });
    } catch {
      // Half written or gone in the meantime.
    }
  }
  return found.sort((a, b) => b.started - a.started);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
