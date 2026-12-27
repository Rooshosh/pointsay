/** The proxy must not be noticed. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { allowInPolicy, allowMicrophone, findPlace } from '../../.test-build/internals.mjs';
import { servePage, servePointsay } from '../tools/serve.mjs';

const HTML = '<!doctype html><html><head><title>x</title></head><body>Blåbær</body></html>';
const large = Buffer.alloc(5_000_000, 'pointsay ');
let site;
let pointsay;
const seen = [];

/** Like fetch, but shows everything and follows nothing. */
function get(path, headers = {}, options = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: pointsay.port, path, headers: { host: `localhost:${pointsay.port}`, ...headers }, ...options }, async response => {
      const chunks = [];
      for await (const chunk of response) chunks.push(chunk);
      resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks), raw: response.rawHeaders });
    });
    request.on('error', reject);
    request.end(options.body);
  });
}

const PAGE = { accept: 'text/html', 'sec-fetch-dest': 'document', 'accept-encoding': 'gzip, br' };

before(async () => {
  site = await servePage(undefined, (request, response) => {
    seen.push(request);
    const html = (headers, body = HTML) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers }).end(body);
    const answers = {
      '/plain': () => html({ etag: '"1"', 'content-length': Buffer.byteLength(HTML) }),
      '/gzip': () => html({ 'content-encoding': 'gzip' }, gzipSync(HTML)),
      '/brotli': () => html({ 'content-encoding': 'br' }, brotliCompressSync(HTML)),
      '/policy': () => html({ 'content-security-policy': "default-src 'self'; script-src 'nonce-abc' 'strict-dynamic'; connect-src 'none'", 'permissions-policy': 'camera=(), microphone=()' }),
      '/away': () => response.writeHead(302, { location: `${site.url.origin}/plain` }).end(),
      '/cookies': () => response.writeHead(200, { 'set-cookie': ['a=1; Path=/', 'b=2; HttpOnly'] }).end(),
      '/data.json': () => response.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' }).end(gzipSync('{"a":1}')),
      '/large': () => response.writeHead(200, { 'content-type': 'video/mp4', 'content-length': large.length }).end(large),
      '/part': () => response.writeHead(206, { 'content-range': 'bytes 2-4/9', 'content-type': 'video/mp4' }).end('int'),
      '/upload': async () => {
        const hash = createHash('sha256');
        for await (const chunk of request) hash.update(chunk);
        response.end(hash.digest('hex'));
      },
      '/stream': () => {
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        response.write('data: first\n\n');
      },
      '/slow-page': () => {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.write('<!doctype html><html><he');
        setTimeout(() => response.write('ad><title>x</title></head><body>shell'), 30);
      },
    };
    answers[request.url]?.();
    return request.url in answers;
  });
  pointsay = await servePointsay(site.url);
});
after(async () => {
  await pointsay.close();
  site.close();
});

const tag = /<head><script src="\/__pointsay\/page\.js" nonce="[^"]+"><\/script><title>/;

test('a page gets one tag, right after the head opens', async () => {
  for (const path of ['/plain', '/gzip', '/brotli']) {
    const { body, headers } = await get(path, PAGE);
    assert.match(body.toString(), tag, path);
    assert.equal(body.toString().replace(/<script src="\/__pointsay[^>]*><\/script>/, ''), HTML, path);
    assert.equal(headers['content-encoding'], undefined);
    assert.equal(headers.etag, undefined);
  }
});

test('HTML that a script fetches, and anything else, passes unchanged', async () => {
  assert.equal((await get('/plain', { 'sec-fetch-dest': 'empty', accept: 'text/html' })).body.toString(), HTML);
  const { body, headers } = await get('/data.json', { 'accept-encoding': 'gzip' });
  assert.equal(headers['content-encoding'], 'gzip');
  assert.deepEqual(body, gzipSync('{"a":1}'));
});

test('the dev server sees its own address', async () => {
  const origin = `http://localhost:${pointsay.port}`;
  await get('/plain', { origin, referer: `${origin}/a?b` });
  const { headers } = seen.at(-1);
  assert.equal(headers.host, site.url.host);
  assert.equal(headers.origin, site.url.origin);
  assert.equal(headers.referer, `${site.url.origin}/a?b`);
  await get('/plain', { origin: 'https://elsewhere.example' });
  assert.equal(seen.at(-1).headers.origin, 'https://elsewhere.example');
});

test('redirects stay with us, cookies and ranges come through', async () => {
  assert.equal((await get('/away', PAGE)).headers.location, `http://localhost:${pointsay.port}/plain`);
  assert.deepEqual((await get('/cookies')).headers['set-cookie'], ['a=1; Path=/', 'b=2; HttpOnly']);
  const part = await get('/part', { range: 'bytes=2-4' });
  assert.equal(part.status, 206);
  assert.equal(part.headers['content-range'], 'bytes 2-4/9');
  assert.equal(seen.at(-1).headers.range, 'bytes=2-4');
});

test('large files, both ways', async () => {
  assert.ok((await get('/large')).body.equals(large));
  const { body } = await get('/upload', {}, { method: 'POST', body: large });
  assert.equal(body.toString(), createHash('sha256').update(large).digest('hex'));
});

test('streams arrive while they are still being written', async () => {
  for (const [path, headers, expected] of [
    ['/stream', {}, /first/],
    ['/slow-page', PAGE, /__pointsay.*shell/s],
  ]) {
    const text = await new Promise((resolve, reject) => {
      const request = http.get({ host: '127.0.0.1', port: pointsay.port, path, headers: { host: `localhost:${pointsay.port}`, ...headers } }, response => {
        let text = '';
        response.on('data', chunk => {
          text += chunk;
          if (expected.test(text)) resolve(text) ?? request.destroy();
        });
      });
      request.on('error', reject);
      setTimeout(() => reject(new Error(`${path} never came`)), 2000).unref();
    });
    assert.match(text, expected);
  }
});

test('a policy lets us in and nobody else', async () => {
  const { headers } = await get('/policy', PAGE);
  const policy = headers['content-security-policy'];
  assert.match(policy, /script-src 'nonce-abc' 'strict-dynamic' http:\/\/localhost:\d+\/__pointsay\/ 'nonce-/);
  assert.match(policy, /connect-src http:\/\/localhost:\d+\/__pointsay\/$/);
  assert.equal(headers['permissions-policy'], 'camera=(), microphone=(self)');
  // A nonce would switch 'unsafe-inline' off and break the page.
  assert.equal(allowInPolicy("script-src 'self' 'unsafe-inline'", 'http://us/', 'n'), "script-src 'self' 'unsafe-inline' http://us/");
  assert.equal(allowInPolicy("img-src 'self'", 'http://us/', 'n'), "img-src 'self'");
  assert.equal(allowInPolicy("default-src 'none'", 'http://us/', 'n'), "default-src 'none'; script-src http://us/; connect-src http://us/");
  assert.equal(allowMicrophone('microphone=(self "https://a.example"), geolocation=()'), 'microphone=(self), geolocation=()');
});

test('the place for the tag', () => {
  const place = html => html.slice(0, findPlace(html));
  assert.equal(place('<!-- <head> --><!doctype html>\n<html lang="a>b">\n<head data-x=">">rest'), '<!-- <head> --><!doctype html>\n<html lang="a>b">\n<head data-x=">">');
  assert.equal(place('<!doctype html><title>no head</title>'), '<!doctype html>');
  assert.equal(place('<header>not a head'), '');
  assert.equal(place('just text'), '');
  for (const unfinished of ['', '<', '<!doct', '<!-- <head>', '<html', '<html lang="a', '<head']) assert.equal(findPlace(unfinished), undefined, unfinished);
});

test('WebSockets, which hot reload needs', async () => {
  const echo = http.createServer().on('upgrade', (request, socket) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nx-origin: ${request.headers.origin}\r\n\r\n`);
    socket.on('data', data => socket.write(`echo ${data}`));
  });
  await new Promise(resolve => echo.listen(0, '127.0.0.1', resolve));
  const target = new URL(`http://localhost:${echo.address().port}`);
  const other = await servePointsay(target);
  const socket = net.connect(other.port, '127.0.0.1');
  socket.write(`GET /hmr HTTP/1.1\r\nhost: localhost:${other.port}\r\norigin: http://localhost:${other.port}\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n`);
  let text = '';
  for await (const chunk of socket) {
    text += chunk;
    if (text.endsWith('\r\n\r\n')) socket.write('hello');
    if (text.endsWith('echo hello')) break;
  }
  assert.match(text, /^HTTP\/1\.1 101/);
  assert.ok(text.includes(`x-origin: ${target.origin}`));
  await other.close();
  echo.closeAllConnections();
  echo.close();
});

test('when the dev server is not there, the page says so and waits', async () => {
  const other = await servePointsay(new URL('http://localhost:9'));
  const response = await fetch(`http://127.0.0.1:${other.port}/`, { headers: { accept: 'text/html' } });
  assert.equal(response.status, 502);
  assert.match(await response.text(), /Nothing answers at/);
  await other.close();
});

test('only this computer, only this page, only with the key', async () => {
  const origin = `http://localhost:${pointsay.port}`;
  const post = headers => get('/__pointsay/api/status', headers, { method: 'POST', body: '{}' });
  assert.equal((await get('/plain', { host: 'evil.example' })).status, 403);
  assert.equal((await get('/plain', { host: `evil.example:${pointsay.port}` })).status, 403);
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ origin: 'http://localhost:1234' })).status, 403);
  assert.equal((await post({ origin: 'null' })).status, 403);
  assert.equal((await post({ origin })).status, 200);
  // The page as the dev server itself serves it, with our script tag in it.
  assert.equal((await post({ origin: site.url.origin })).status, 200);
  assert.equal((await get('/__pointsay/agent/last', { origin })).status, 401);
  assert.equal((await get('/__pointsay/agent/last', { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await get('/__pointsay/agent/last', { authorization: `Bearer ${pointsay.key}` })).status, 200);
});

test('behind an https address of another computer: that name is ours, and no other', async () => {
  const address = new URL('https://dev.example:8443');
  const remote = await servePointsay(site.url, { address });
  const ask = (path, headers, options = {}) => get(path, { host: address.host, ...headers }, { port: remote.port, ...options });
  try {
    assert.equal((await ask('/plain', PAGE)).status, 200);
    assert.equal((await ask('/away')).headers.location, 'https://dev.example:8443/plain');
    assert.match((await ask('/policy', PAGE)).headers['content-security-policy'], /connect-src https:\/\/dev\.example:8443\/__pointsay\//);
    const status = origin => ask('/__pointsay/api/status', { origin }, { method: 'POST' });
    assert.equal((await status(address.origin)).status, 200);
    assert.equal((await status('http://dev.example:8443')).status, 403);
    assert.equal((await status('https://evil.example')).status, 403);
    assert.equal((await ask('/plain', { host: 'dev.example' })).status, 403);
    assert.equal((await ask('/plain', { host: `localhost:${remote.port}` })).status, 200);
    await ask('/plain', { origin: address.origin });
    assert.equal(seen.at(-1).headers.origin, site.url.origin);
  } finally {
    await remote.close();
  }
});
