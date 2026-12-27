#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { announce, findRunning, type Running } from './server/registry.js';
import { PointsayServer } from './server/server.js';
import { findDevServer } from './server/find.js';
import { LANGUAGES } from './shared/languages.js';
import { MODELS, type ModelName } from './speech/models.js';
import { version } from './version.js';

const HELP = `pointsay ${version}
Talk about your web page while you point at it. Your coding agent gets the words, with the exact element behind each.

  npx pointsay http://localhost:3000    open your page with the button in it
  npx pointsay                          the same, for the dev server found on this computer
  npx pointsay mcp                      let an agent wait for reviews (started by the agent)

  --port <number>       where the page appears (4747, or the next free one)
  --address <url>       where your browser finds pointsay, when it runs on another computer behind https
  --language <code>     what you speak, such as en, no or de (found out by itself)
  --model <name>        tiny, base or small: faster or more exact (base)
  --no-open             do not open the browser
`;

const FIRST_PORT = 4747;
const isTerminal = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (text: string) => (isTerminal ? `\x1b[${code}m${text}\x1b[0m` : text);
const yellow = paint('38;5;220');
const bold = paint('1');
const soft = paint('2');

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string' },
      address: { type: 'string' },
      language: { type: 'string' },
      model: { type: 'string', default: 'base' },
      'no-open': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) return console.log(version);
  if (values.help) return console.log(HELP);
  if (positionals[0] === 'mcp') {
    const { serveMcp } = await import('./mcp/server.js');
    return serveMcp();
  }
  if (!(values.model! in MODELS)) throw new Error(`--model is one of ${Object.keys(MODELS).join(', ')}`);

  if (values.language && !Object.hasOwn(LANGUAGES, values.language)) throw new Error(`--language is one of ${Object.keys(LANGUAGES).sort().join(', ')}`);

  const shown = values.address === undefined ? undefined : readTarget(values.address);
  if (shown && shown.protocol !== 'https:') throw new Error('--address must start with https:// because browsers give a page on another computer the microphone only then.');

  const target = positionals[0] ? readTarget(positionals[0]) : await findDevServer();
  if (!target) throw new Error('No dev server found on this computer. Say where your page is: npx pointsay http://localhost:3000');

  const running = values.port || shown ? undefined : await findSame(target);
  if (running) {
    const address = running.url + target.pathname + target.search;
    console.log(`\n  ${yellow('●')} ${bold(address)}  ${soft('pointsay already runs for this page. Go on there.')}\n`);
    if (!values['no-open']) openBrowser(address);
    return;
  }

  const settings = { target, address: shown, model: values.model as ModelName, language: values.language, folder: process.cwd() };
  const server = await listen(settings, values.port);
  const address = (shown?.origin ?? server.url) + target.pathname + target.search;
  console.log(`\n  ${yellow('●')} ${bold(address)}  ${soft(`your page at ${target.origin}, with a button to talk`)}`);
  console.log(`    ${soft('Press it or')} ${process.platform === 'darwin' ? '⌥S' : 'Alt+S'}${soft(`, talk, and click what you mean. ${shown ? 'What you say goes only to this computer, over that address.' : 'Nothing you say leaves this computer.'}`)}\n`);

  const withdraw = await announce({ url: server.url, target: target.origin, key: server.key, folder: process.cwd(), pid: process.pid, version, started: Date.now() });
  const stop = async () => {
    await withdraw();
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  if (shown) console.log(`    ${soft(`Point that address at http://127.0.0.1:${server.port} on this computer.`)}\n`);
  else if (!values['no-open']) openBrowser(address);
  await server.prepare(showProgress).catch(error => {
    // Everything else works, and the next review tries again.
    console.error(`\n    ${error.message}\n    Without the speech model nothing can be written down. It is tried again with the next review.\n`);
  });
}

/** Two for one page would leave open which of them an agent waits for. */
async function findSame(target: URL): Promise<Running | undefined> {
  for (const running of await findRunning()) {
    if (running.target !== target.origin || running.folder !== process.cwd() || running.version !== version) continue;
    const address = `${running.url.replace('localhost', '127.0.0.1')}/pointsay.js`;
    const answer = await fetch(address, { method: 'HEAD', signal: AbortSignal.timeout(1000) }).catch(() => undefined);
    if (answer?.ok) return running;
  }
  return undefined;
}

async function listen(settings: Omit<ConstructorParameters<typeof PointsayServer>[0], 'port' | 'onReview'>, asked?: string): Promise<PointsayServer> {
  const first = asked ? Number(asked) : FIRST_PORT;
  for (let port = first; ; port++) {
    const server = new PointsayServer({
      ...settings,
      port,
      onReview: ({ seconds, marks }) => console.log(`  ${yellow('●')} ${Math.round(seconds)} s, ${marks.length} ${marks.length === 1 ? 'mark' : 'marks'}`),
    });
    try {
      await server.listen();
      return server;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
      if (asked) throw new Error(`Port ${port} is in use.`);
      if (port > first + 50) throw error;
    }
  }
}

function readTarget(text: string): URL {
  const address = /^\d+$/.test(text) ? `http://localhost:${text}` : /^https?:\/\//.test(text) ? text : `http://${text}`;
  if (!URL.canParse(address)) throw new Error(`Not an address: ${text}`);
  return new URL(address);
}

/** The model is fetched while the person looks at the page, so that the first review need not wait for it. */
function showProgress(loaded: number, total: number): void {
  const text = `Fetching the speech model, only this once: ${Math.round(loaded / 1e6)} of ${Math.round(total / 1e6)} MB`;
  if (process.stdout.isTTY) process.stdout.write(`\r    ${text}${loaded === total ? '. Done.\n\n' : ''}`);
  else if (loaded === 0 || loaded === total) console.log(`    ${text}`);
}

function openBrowser(address: string): void {
  const [command, ...args] =
    process.platform === 'darwin' ? ['open', address] : process.platform === 'win32' ? ['cmd', '/c', 'start', '""', address.replace(/&/g, '^&')] : ['xdg-open', address];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => {}); // the address is on the screen
  child.unref();
}

main().catch(error => {
  console.error(`pointsay: ${error.message}`);
  process.exit(1);
});
