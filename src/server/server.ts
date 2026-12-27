/** The local server: our own few addresses, and the person's page behind everything else. */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LANGUAGES } from '../shared/languages.js';
import { toMarkdown } from '../shared/markdown.js';
import type { Review } from '../shared/types.js';
import type { ModelName } from '../speech/models.js';
import { hasKey, isOurHost, isOurPage } from './access.js';
import { PREFIX, Proxy } from './proxy.js';
import { Recording } from './recording.js';
import { Reviews } from './reviews.js';
import { Sources } from './sources.js';
import { Speech } from './speech.js';

const LARGEST_BODY = 16 * 1024 * 1024;
/** A recording whose page is gone for this long is over. */
const ABANDONED = 20_000;

export interface Settings {
  target: URL;
  port: number;
  /** Where the browser reaches this server, when that is another computer. */
  address?: URL;
  model: ModelName;
  language?: string;
  /** Where the project is, for paths an agent can open. */
  folder: string;
  onReview?(review: Review): void;
}

/** Asking again will not help. */
class Gone extends Error {}

export class PointsayServer {
  readonly key = randomBytes(24).toString('base64url');
  port = 0;
  private readonly nonce = randomBytes(16).toString('base64');
  private readonly speech: Speech;
  private readonly proxy: Proxy;
  private readonly sources: Sources;
  private readonly reviews = new Reviews();
  private readonly server: Server;
  private recording: Recording | undefined;
  /** The last one that is over, with its sound, in case it was taken for the wrong language. */
  private spoken: Recording | undefined;
  private readonly watch: NodeJS.Timeout;

  constructor(private readonly settings: Settings) {
    this.speech = new Speech(settings.model);
    this.proxy = new Proxy(settings.target, this.nonce, settings.address);
    this.sources = new Sources(settings.target, settings.folder);
    this.server = createServer((request, response) => void this.handle(request, response));
    this.server.on('upgrade', (request, socket, head) => {
      if (isOurHost(request, this.port, settings.address)) this.proxy.upgrade(request, socket, head);
      else socket.destroy();
    });
    // Streams and long waits are normal here.
    this.server.requestTimeout = 0;
    this.watch = setInterval(() => void this.endAbandoned(), 5000).unref();
  }

  get url(): string {
    return `http://localhost:${this.port}`;
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.settings.port, '127.0.0.1', resolve);
    });
    this.port = (this.server.address() as AddressInfo).port;
  }

  /** Fetches the speech model and starts it before it is needed. */
  async prepare(onProgress: (loaded: number, total: number) => void): Promise<void> {
    let shown = -1;
    const watch = setInterval(() => {
      const { state } = this.speech;
      if (state.state !== 'loading' || !state.total || state.loaded === shown) return;
      onProgress((shown = state.loaded), state.total);
    }, 200);
    await this.speech.start().finally(() => clearInterval(watch));
  }

  async close(): Promise<void> {
    clearInterval(this.watch);
    this.proxy.close();
    this.server.closeAllConnections();
    this.server.close();
    await this.speech.stop();
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!isOurHost(request, this.port, this.settings.address)) {
      return void response.writeHead(403).end('pointsay answers to localhost only. Is this another computer? Start it with --address and what the browser shows.\n');
    }
    const url = new URL(request.url!, this.url);
    try {
      if (url.pathname === '/pointsay.js') return await sendFile(response, 'page.js');
      if (!url.pathname.startsWith(PREFIX)) return this.proxy.forward(request, response);
      const path = url.pathname.slice(PREFIX.length);
      if (path === 'page.js' || path === 'microphone.js') return await sendFile(response, path);
      if (path.startsWith('agent/')) return await this.answerAgent(path.slice(6), url, request, response);
      if (path.startsWith('api/')) return await this.answerPage(path.slice(4), url, request, response);
      response.writeHead(404).end();
    } catch (error) {
      if (!response.headersSent) sendJson(response, error instanceof Gone ? 410 : 500, { error: (error as Error).message });
      else response.destroy();
    }
  }

  private async answerPage(action: string, url: URL, request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!isOurPage(request, this.settings.target, this.settings.address)) return sendJson(response, 403, { error: 'Not a page of yours' });
    response.setHeader('access-control-allow-origin', request.headers.origin!);
    response.setHeader('vary', 'origin');
    if (request.method === 'OPTIONS') {
      return void response.writeHead(204, { 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' }).end();
    }
    if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST only' });
    const body = await readBody(request);
    if (action === 'sound') {
      const { searchParams: query } = url;
      const samples = new Int16Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length - (body.length % 2)));
      const number = (name: string) => Number(query.get(name));
      this.current(query.get('recording')).addSound(query.get('take')!, number('rate'), number('began'), number('from'), samples);
      return sendJson(response, 200, {});
    }
    sendJson(response, 200, (await this.act(action, body.length ? JSON.parse(body.toString()) : {})) ?? {});
  }

  /** What the page can ask for. */
  private async act(action: string, input: any): Promise<object | void> {
    switch (action) {
      case 'status':
        return { speech: this.speech.state, recording: this.recording?.id, waiting: this.reviews.agentsWaiting };
      case 'start':
        this.speech.start().catch(() => {});
        this.recording = new Recording(randomBytes(6).toString('hex'), input, this.speech, known(input.language) ?? this.settings.language);
        return { recording: this.recording.id };
      case 'gestures':
        return this.current(input.recording).addGestures(input.gestures);
      case 'cancel':
        this.recording = undefined;
        return;
      case 'stop': {
        const review = await this.finish(this.current(input.recording));
        return { review, waiting: this.reviews.agentsWaiting };
      }
      case 'language': {
        const { spoken } = this;
        const language = known(input.language);
        if (!language) throw new Error('Whisper does not know that language');
        if (spoken?.id !== input.review) throw new Gone('The sound of this review is gone, so it cannot be heard again');
        spoken!.speak(language);
        return { review: await this.finish(spoken!) };
      }
      case 'review':
        return { review: this.reviews.get(input.review), waiting: this.reviews.agentsWaiting };
      case 'correct':
        return { review: this.reviews.correct(input.review, input.tokens) };
      case 'markdown': {
        const review = this.reviews.get(input.review);
        if (!review) throw new Gone('That review is gone, because pointsay was started again');
        return { markdown: toMarkdown(review) };
      }
      case 'copied':
        return this.reviews.copied(input.review);
      case 'send':
        return this.reviews.send(input.review);
      case 'discard':
        return this.reviews.discard(input.review);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  private async answerAgent(action: string, url: URL, request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!hasKey(request, this.key)) return sendJson(response, 401, { error: 'Wrong key' });
    const send = (review: Review | undefined) => sendJson(response, 200, review ? { markdown: toMarkdown(review), review } : {});
    if (action === 'last') return send(this.reviews.last());
    if (action === 'next') {
      const gone = new AbortController();
      response.on('close', () => gone.abort());
      return send(await this.reviews.next(Number(url.searchParams.get('seconds') ?? 60) * 1000, gone.signal));
    }
    sendJson(response, 404, { error: `Unknown action: ${action}` });
  }

  private current(id: string | null): Recording {
    if (!this.recording || this.recording.id !== id) throw new Gone('This recording is over');
    return this.recording;
  }

  private async finish(recording: Recording): Promise<Review> {
    recording.stopped = true;
    const review = await recording.finish();
    await this.sources.resolve([...review.marks, ...review.maybe].map(({ target }) => target));
    if (this.recording === recording) this.recording = undefined;
    this.spoken = recording;
    this.reviews.add(review);
    this.settings.onReview?.(review);
    return review;
  }

  /** The tab was closed. What was said may still be worth having. */
  private async endAbandoned(): Promise<void> {
    const { recording } = this;
    if (!recording || recording.stopped || Date.now() - recording.lastSeen < ABANDONED) return;
    this.recording = undefined;
    const review = await this.finish(recording).catch(() => undefined);
    if (review?.tokens.length) this.reviews.send(review.id);
  }
}

const known = (language: unknown) => Object.keys(LANGUAGES).find(code => code === language);

function sendJson(response: ServerResponse, status: number, value: object): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value));
}

async function sendFile(response: ServerResponse, name: string): Promise<void> {
  const content = await readFile(new URL(name, import.meta.url));
  response.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'no-cache',
    // The script tag may stand on the dev server's own page.
    'access-control-allow-origin': '*',
    'cross-origin-resource-policy': 'cross-origin',
  });
  response.end(content);
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > LARGEST_BODY) throw new Error('Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
