/**
 * The MCP server, over standard input and output. It finds the pointsay that runs in the person's terminal and hands
 * reviews on.
 *
 * From version 2026-07-28 on, every request says which version it speaks. Older clients say so once, in `initialize`.
 * Both work here.
 */
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { findRunning, type Running } from '../server/registry.js';
import { version } from '../version.js';

const VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const NEWEST_WITH_HANDSHAKE = VERSIONS[1];
const META = 'io.modelcontextprotocol';
const SERVER = { name: 'pointsay', version };
const INSTRUCTIONS =
  'The user can talk about their web page and click what they mean. Each [number] in a review stands before the words that ' +
  'go with it and names the exact element below. Ask for a review when words like "make it nicer" leave open what is meant.';
const NOT_RUNNING =
  'pointsay is not running. Start it in the background with `npx pointsay http://localhost:3000`, with the address of the ' +
  'dev server, or ask the user to. Then call this again.';

/** Many clients give up on a tool after a minute. */
const WAIT = 50;
const LONGEST_WAIT = 3600;

const seconds = { type: 'number', description: `How long to wait, ${WAIT} by default. Ask for more if your client allows tools to run longer than a minute.` };

const TOOLS = [
  {
    name: 'wait_for_review',
    description: "Wait for the user's next spoken review of their web page: what they said, with the exact element, source file and line behind each thing they clicked.",
    inputSchema: { type: 'object', properties: { seconds } },
    annotations: { title: 'Wait for a spoken review', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'last_review',
    description: 'Read the last spoken review again.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Last spoken review', readOnlyHint: true, openWorldHint: false },
  },
];

interface Request {
  id?: string | number;
  method: string;
  params?: Record<string, any>;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

export async function serveMcp(input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
  const running = new Map<string | number, AbortController>();
  const send = (message: object) => output.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');

  async function answer({ method, params = {} }: Request, signal: AbortSignal): Promise<object> {
    const asked = params._meta?.[`${META}/protocolVersion`];
    if (asked && asked !== VERSIONS[0]) throw new RpcError(-32022, 'Unsupported protocol version', { supported: VERSIONS, requested: asked });
    // Lists may be kept for an hour: they change only when pointsay is updated.
    const listed = asked ? { ttlMs: 3_600_000, cacheScope: 'public' } : {};
    const complete = (result: object) => (asked ? { resultType: 'complete', ...result, _meta: { [`${META}/serverInfo`]: SERVER } } : result);

    switch (method) {
      case 'initialize': {
        const wanted = params.protocolVersion;
        const protocolVersion = VERSIONS.indexOf(wanted) > 0 ? wanted : NEWEST_WITH_HANDSHAKE;
        return { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS };
      }
      case 'server/discover':
        return complete({ supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...listed });
      case 'ping':
        return {};
      case 'tools/list':
        return complete({ tools: TOOLS, ...listed });
      case 'tools/call': {
        if (!TOOLS.some(tool => tool.name === params.name)) throw new RpcError(-32602, `Unknown tool: ${params.name}`);
        const stop = keepAlive(params._meta?.progressToken);
        try {
          return complete({ content: [{ type: 'text', text: await call(params.name, params.arguments ?? {}, signal) }] });
        } catch (error) {
          return complete({ content: [{ type: 'text', text: (error as Error).message }], isError: true });
        } finally {
          stop();
        }
      }
      default:
        throw new RpcError(-32601, `Unknown method: ${method}`);
    }
  }

  /** Tells a client that asked for it that we are still there, so that it goes on waiting. */
  function keepAlive(progressToken: string | number | undefined): () => void {
    if (progressToken === undefined) return () => {};
    let progress = 0;
    const timer = setInterval(() => {
      send({ method: 'notifications/progress', params: { progressToken, progress: ++progress, message: 'Waiting for the spoken review' } });
    }, 10_000);
    return () => clearInterval(timer);
  }

  async function handle(text: string): Promise<void> {
    let request: Request;
    try {
      request = JSON.parse(text);
    } catch {
      return void send({ id: null, error: { code: -32700, message: 'Not JSON' } });
    }
    const { id, method, params } = request ?? {};
    if (typeof method !== 'string') return void send({ id: id ?? null, error: { code: -32600, message: 'Not a request' } });
    if (method === 'notifications/cancelled') return running.get(params?.requestId)?.abort();
    if (id === undefined) return; // another notification

    const cancel = new AbortController();
    running.set(id, cancel);
    try {
      const result = await answer(request, cancel.signal);
      if (!cancel.signal.aborted) send({ id, result });
    } catch (error) {
      const { code = -32603, message, data } = error as RpcError;
      if (!cancel.signal.aborted) send({ id, error: { code, message, ...(data !== undefined && { data }) } });
    } finally {
      running.delete(id);
    }
  }

  for await (const text of createInterface({ input })) if (text.trim()) void handle(text);
  for (const cancel of running.values()) cancel.abort(); // the client is gone
}

async function call(name: string, args: Record<string, any>, signal: AbortSignal): Promise<string> {
  const pointsay = await choose();
  if (!pointsay) throw new Error(NOT_RUNNING);
  if (name === 'last_review') return (await ask(pointsay, 'last', signal)) ?? 'There is no review yet.';
  const wait = Math.min(Math.max(Number(args.seconds) || WAIT, 1), LONGEST_WAIT);
  const review = await ask(pointsay, `next?seconds=${wait}`, signal);
  return review ?? `No review yet. The user can talk at ${pointsay.url}: button in the corner or Alt+S, click what is meant, press again. Call this again to go on waiting.`;
}

/** Of several, the newest one for the project the agent works in. */
async function choose(): Promise<Running | undefined> {
  const all = await findRunning();
  const here = process.cwd();
  return all.find(({ folder }) => folder === here) ?? all.find(({ folder }) => here.startsWith(folder) || folder.startsWith(here)) ?? all[0];
}

async function ask({ url, key }: Running, path: string, signal: AbortSignal): Promise<string | undefined> {
  // Not localhost: that may first try an address on which nobody listens.
  const address = new URL(`/__pointsay/agent/${path}`, url.replace('localhost', '127.0.0.1'));
  const response = await fetch(address, { headers: { authorization: `Bearer ${key}` }, signal }).catch(error => {
    throw new Error(signal.aborted ? 'Cancelled' : `pointsay stopped answering (${error.cause?.code ?? error.message}). ${NOT_RUNNING}`);
  });
  const answer: any = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer.markdown;
}
