/** Stands between the browser and the dev server and is meant not to be noticed by either. */
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import https from 'node:https';
import type { Duplex } from 'node:stream';
import { pipeline } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { ourOrigin } from './access.js';
import { allowInPolicy, allowMicrophone, requestHeaders, responseHeaders, type Ends } from './headers.js';
import { Injector } from './inject.js';
import { waitingPage } from './waiting-page.js';

export const PREFIX = '/__pointsay/';

export class Proxy {
  private readonly agent: http.Agent;
  private readonly client: typeof http | typeof https;
  /** A dev server on this computer usually signs its own certificate. */
  private readonly trust: { rejectUnauthorized?: boolean };

  constructor(
    private readonly target: URL,
    private readonly nonce: string,
    private readonly address?: URL,
  ) {
    this.client = target.protocol === 'https:' ? https : http;
    const local = /^(localhost|127\.|\[::1\])/.test(target.hostname);
    this.trust = local ? { rejectUnauthorized: false } : {};
    this.agent = new this.client.Agent({ keepAlive: true, ...this.trust });
  }

  forward(request: IncomingMessage, response: ServerResponse): void {
    const ends = this.ends(request);
    const isPage = wantsPage(request);
    const headers = requestHeaders(request.headers, ends);
    if (isPage) {
      // The page changes on its way, so it must come whole and readable.
      headers['accept-encoding'] = 'identity';
      delete headers['if-none-match'];
      delete headers['if-modified-since'];
      delete headers.range;
    }

    const upstream = this.client.request(this.options(request, headers), answer => {
      const out = responseHeaders(answer.headers, ends);
      if (isPage && isHtml(answer) && request.method !== 'HEAD') {
        this.sendPage(answer, response, out, ends);
      } else {
        response.writeHead(answer.statusCode!, answer.statusMessage, out);
        response.flushHeaders();
        pipeline(answer, response, () => {});
      }
    });
    upstream.on('error', (error: NodeJS.ErrnoException) => {
      if (response.headersSent) return void response.destroy();
      if (!isPage) return void response.writeHead(502, { 'content-type': 'text/plain' }).end(`pointsay: ${this.target.origin}: ${error.message}\n`);
      response.writeHead(502, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(waitingPage(this.target.origin, error.code ?? error.message));
    });
    response.on('close', () => upstream.destroy());
    pipeline(request, upstream, () => {});
  }

  /** WebSockets, which hot reload needs. */
  upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const headers = { ...requestHeaders(request.headers, this.ends(request)), connection: 'Upgrade', upgrade: request.headers.upgrade };
    const upstream = this.client.request({ ...this.options(request, headers), agent: false, ...this.trust });
    let other: Duplex | undefined;
    const close = () => {
      socket.destroy();
      upstream.destroy();
      other?.destroy();
    };
    socket.on('error', close);
    upstream.on('error', close);
    upstream.on('response', answer => {
      // The dev server did not want a WebSocket here.
      socket.write(statusLine(answer) + 'connection: close\r\n\r\n');
      pipeline(answer, socket, () => {});
    });
    upstream.on('upgrade', (answer, upgraded, otherHead) => {
      other = upgraded;
      socket.write(statusLine(answer) + headerLines(answer) + '\r\n');
      if (otherHead.length) socket.write(otherHead);
      if (head.length) other.write(head);
      other.on('error', close);
      other.on('close', close);
      // A side that says it is done is gone: WebSockets are never half open.
      socket.on('end', close);
      socket.on('close', close);
      socket.pipe(other).pipe(socket);
    });
    upstream.end();
  }

  close(): void {
    this.agent.destroy();
  }

  private ends(request: IncomingMessage): Ends {
    const host = request.headers.host!;
    const target = new URL(this.target.origin);
    // One app may serve several names, such as acme.localhost.
    const name = host.replace(/:\d+$/, '');
    if (name.endsWith('.localhost')) target.hostname = name;
    return { target, proxy: ourOrigin(request, this.address) };
  }

  private options(request: IncomingMessage, headers: http.OutgoingHttpHeaders): http.RequestOptions {
    const { protocol, hostname, port } = this.target;
    return { protocol, hostname: hostname.replace(/^\[|\]$/g, ''), port, method: request.method, path: request.url, headers, agent: this.agent };
  }

  private sendPage(answer: IncomingMessage, response: ServerResponse, out: http.OutgoingHttpHeaders, { proxy }: Ends): void {
    const source = proxy + PREFIX;
    for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified', 'accept-ranges']) delete out[name];
    for (const name of ['content-security-policy', 'content-security-policy-report-only']) {
      if (out[name]) out[name] = allowInPolicy(String(out[name]), source, this.nonce);
    }
    if (out['permissions-policy']) out['permissions-policy'] = allowMicrophone(String(out['permissions-policy']));
    response.writeHead(answer.statusCode!, answer.statusMessage, out);
    const injector = new Injector(`<script src="${PREFIX}page.js" nonce="${this.nonce}"></script>`);
    const decoder = decoderFor(answer.headers['content-encoding']);
    if (decoder) pipeline(answer, decoder, injector, response, () => {});
    else pipeline(answer, injector, response, () => {});
  }
}

/** Only whole pages get the button, not pieces of HTML that scripts fetch, and not frames. */
function wantsPage({ method, headers }: IncomingMessage): boolean {
  if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') return false;
  const destination = headers['sec-fetch-dest'];
  return destination ? destination === 'document' : /text\/html/.test(headers.accept ?? '');
}

const isHtml = (answer: IncomingMessage) => /^\s*(text\/html|application\/xhtml\+xml)/i.test(answer.headers['content-type'] ?? '');

/** We ask for plain text, but not every server listens. */
function decoderFor(encoding = '') {
  if (encoding === 'gzip' || encoding === 'x-gzip') return createGunzip();
  if (encoding === 'br') return createBrotliDecompress();
  if (encoding === 'deflate') return createInflate();
  return undefined;
}

const statusLine = (answer: IncomingMessage) => `HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\n`;

function headerLines({ rawHeaders }: IncomingMessage): string {
  let lines = '';
  for (let i = 0; i < rawHeaders.length; i += 2) lines += `${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`;
  return lines;
}
