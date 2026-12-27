/** Finds the dev server for those who do not say where it is. */
import { connect } from 'node:net';

/** Next.js, Vite, Astro, Angular, Vue CLI, Parcel, Storybook, and what people pick themselves. */
const USUAL = [3000, 5173, 4321, 4200, 8080, 3001, 5174, 1234, 6006, 8000, 5000];

export async function findDevServer(): Promise<URL | undefined> {
  const open = await Promise.all(USUAL.map(servesPages));
  const index = open.indexOf(true);
  return index < 0 ? undefined : new URL(`http://localhost:${USUAL[index]}`);
}

async function servesPages(port: number): Promise<boolean> {
  if (!(await isOpen(port))) return false;
  try {
    const answer = await fetch(`http://localhost:${port}/`, { headers: { accept: 'text/html' }, signal: AbortSignal.timeout(5000) });
    await answer.body?.cancel();
    return /html/.test(answer.headers.get('content-type') ?? '');
  } catch {
    return false;
  }
}

function isOpen(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ port, host: 'localhost' });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500, () => done(false));
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
  });
}
