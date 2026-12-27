/**
 * Who may talk to us. Another web page in the same browser can send requests here as well, but it cannot lie about its
 * Origin, and a hostile name that points to 127.0.0.1 shows in Host.
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9.-]+\.localhost)$/i;

/** @param address where the browser reaches us, if that is not this computer */
export function isOurHost({ headers }: IncomingMessage, port: number, address?: URL): boolean {
  if (address && headers.host === address.host) return true;
  const [, name, given] = /^(.*?)(?::(\d+))?$/.exec(headers.host ?? '') ?? [];
  return LOCAL.test(name ?? '') && Number(given ?? 80) === port;
}

/** Our own address, as the browser that sent this knows it. */
export function ourOrigin({ headers }: IncomingMessage, address?: URL): string {
  return address && headers.host === address.host ? address.origin : `http://${headers.host}`;
}

/** The page behind the proxy, or the dev server's own page with our script in it. */
export function isOurPage(request: IncomingMessage, target: URL, address?: URL): boolean {
  const { origin } = request.headers;
  if (!origin || !URL.canParse(origin)) return false;
  if (origin === ourOrigin(request, address)) return true;
  const from = new URL(origin);
  return from.protocol === target.protocol && from.port === target.port && (from.hostname === target.hostname || (LOCAL.test(from.hostname) && LOCAL.test(target.hostname)));
}

export function hasKey({ headers }: IncomingMessage, key: string): boolean {
  const given = Buffer.from(headers.authorization ?? '');
  const wanted = Buffer.from(`Bearer ${key}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
