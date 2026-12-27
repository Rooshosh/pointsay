/**
 * Who may talk to us. Another web page in the same browser can send requests here as well, but it cannot lie about its
 * Origin, and a hostile name that points to 127.0.0.1 shows in Host.
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9.-]+\.localhost)$/i;

export function isOurHost({ headers }: IncomingMessage, port: number): boolean {
  const [, name, given] = /^(.*?)(?::(\d+))?$/.exec(headers.host ?? '') ?? [];
  return LOCAL.test(name ?? '') && Number(given ?? 80) === port;
}

/** The page behind the proxy, or the dev server's own page with our script in it. */
export function isOurPage({ headers }: IncomingMessage, target: URL): boolean {
  const { origin } = headers;
  if (!origin || !URL.canParse(origin)) return false;
  if (origin === `http://${headers.host}`) return true;
  const from = new URL(origin);
  return from.protocol === target.protocol && from.port === target.port && (from.hostname === target.hostname || (LOCAL.test(from.hostname) && LOCAL.test(target.hostname)));
}

export function hasKey({ headers }: IncomingMessage, key: string): boolean {
  const given = Buffer.from(headers.authorization ?? '');
  const wanted = Buffer.from(`Bearer ${key}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
