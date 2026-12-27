/** Changes the few headers that would tell the page, or the dev server, that a proxy stands between them. */
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from 'node:http';

const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];

export interface Ends {
  /** Where the person's dev server is, such as `http://localhost:3000`. */
  target: URL;
  /** Where the browser thinks it is, such as `http://localhost:4747`. */
  proxy: string;
}

/** What the dev server gets: it must see its own address, or it will refuse form posts and hot reload. */
export function requestHeaders(headers: IncomingHttpHeaders, { target, proxy }: Ends): OutgoingHttpHeaders {
  const out: OutgoingHttpHeaders = { ...headers };
  for (const name of HOP_BY_HOP) delete out[name];
  out.host = target.host;
  if (headers.origin === proxy) out.origin = target.origin;
  if (headers.referer?.startsWith(`${proxy}/`)) out.referer = target.origin + headers.referer.slice(proxy.length);
  return out;
}

export function responseHeaders(headers: IncomingHttpHeaders, { target, proxy }: Ends): OutgoingHttpHeaders {
  const out: OutgoingHttpHeaders = { ...headers };
  for (const name of HOP_BY_HOP) delete out[name];
  for (const name of ['location', 'content-location', 'access-control-allow-origin'] as const) {
    const value = out[name];
    if (typeof value === 'string' && sameOrigin(value, target)) out[name] = proxy + value.slice(new URL(value).origin.length);
  }
  if (target.protocol === 'https:') {
    // The browser reaches us over http, on another host.
    delete out['strict-transport-security'];
    if (headers['set-cookie']) out['set-cookie'] = headers['set-cookie'].map(localCookie);
  }
  return out;
}

function sameOrigin(value: string, target: URL): boolean {
  return URL.canParse(value) && new URL(value).origin === target.origin;
}

function localCookie(cookie: string): string {
  const [pair, ...attributes] = cookie.split(';');
  const kept = attributes.filter(attribute => !/^\s*(domain=|secure\s*$|partitioned\s*$)/i.test(attribute));
  return [pair, ...kept.map(attribute => attribute.replace(/samesite=none/i, 'SameSite=Lax'))].join(';');
}

/**
 * Lets our own script through a content security policy, and nothing else.
 *
 * @param source our own address, such as `http://localhost:4747/__pointsay/`
 */
export function allowInPolicy(policy: string, source: string, nonce: string): string {
  return policy
    .split(',')
    .map(one => {
      const directives = one.split(';').map(text => text.trim()).filter(Boolean).map(text => text.split(/\s+/));
      const find = (name: string) => directives.find(directive => directive[0].toLowerCase() === name);
      const allow = (name: string, fallbacks: string[]) => {
        let directive = find(name);
        if (!directive) {
          const fallback = fallbacks.map(find).find(Boolean);
          if (!fallback) return; // nothing restricts this
          directives.push((directive = [name, ...fallback.slice(1)]));
        }
        const values = directive.slice(1).filter(value => value.toLowerCase() !== "'none'");
        // A nonce switches 'unsafe-inline' off, so only add ours where nonces or hashes are already in use.
        const strict = name.startsWith('script') && values.some(value => /^'(nonce-|sha\d+-|strict-dynamic)/i.test(value));
        directive.splice(1, Infinity, ...values, source, ...(strict ? [`'nonce-${nonce}'`] : []));
      };
      if (find('script-src-elem')) allow('script-src-elem', []);
      allow('script-src', ['default-src']);
      allow('connect-src', ['default-src']);
      return directives.map(directive => directive.join(' ')).join('; ');
    })
    .join(', ');
}

/** A page that forbids itself the microphone would forbid it to us. */
export function allowMicrophone(policy: string): string {
  return policy.replace(/microphone=(?:\(\s*\)|\([^)]*\)|\*|self)/gi, 'microphone=(self)');
}
