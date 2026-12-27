/** What the server process itself connects to: the dev server, and once the place where the model is. Needs no browser. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Speech } from '../../dist/index.js';
import { servePage } from '../tools/serve.mjs';
import { readWav } from '../tools/wav.mjs';

const GUARD = new URL('../tools/refuse.mjs', import.meta.url).href;
const models = process.env.POINTSAY_MODELS ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'pointsay');

/** Stands in for Hugging Face, with the files that are already here. */
async function serveModel() {
  const speech = new Speech('base');
  await speech.start(); // makes sure that they are
  await speech.stop();
  const [folder] = await readdir(join(models, 'onnx-community'));
  const server = http.createServer(({ url }, response) => {
    const file = join(models, 'onnx-community', folder, url.replace(/^.*?\/resolve\/[^/]+\//, ''));
    createReadStream(file).on('error', () => response.writeHead(404).end()).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

test('started a second time for the same page, it points to the first', async () => {
  const work = await mkdtemp(join(tmpdir(), 'pointsay-'));
  const site = await servePage();
  const env = { ...process.env, POINTSAY_HOME: work };
  const cli = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
  const start = () => {
    const child = spawn(process.execPath, [cli, site.url.href, '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    const address = new Promise(resolve => child.stdout.on('data', data => /localhost:\d+/.test((text += data)) && resolve(/localhost:\d+/.exec(text)[0])));
    return { child, address, text: () => text, ended: new Promise(resolve => child.on('exit', resolve)) };
  };
  const first = start();
  try {
    const address = await first.address;
    while (!(await readdir(work)).length) await new Promise(resolve => setTimeout(resolve, 50));
    const second = start();
    assert.equal(await second.address, address);
    assert.equal(await second.ended, 0);
    assert.match(second.text(), /already runs/);
  } finally {
    first.child.kill();
    site.close();
    await rm(work, { recursive: true, force: true });
  }
});

test('the server process contacts the dev server and the place of the model, and nothing else', async () => {
  const work = await mkdtemp(join(tmpdir(), 'pointsay-'));
  const site = await servePage();
  const host = await serveModel();
  const hub = `127.0.0.1:${host.address().port}`;
  const port = 4900 + Math.floor(Math.random() * 90);
  const env = {
    ...process.env,
    NODE_OPTIONS: `--import=${GUARD}`,
    ALLOWED: [`localhost:${site.url.port}`, hub, `127.0.0.1:${port}`].join(),
    CONNECTIONS: join(work, 'connections'),
    HF_ENDPOINT: `http://${hub}`,
    POINTSAY_MODELS: join(work, 'models'),
    POINTSAY_HOME: join(work, 'home'),
  };
  const cli = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
  const pointsay = spawn(process.execPath, [cli, site.url.href, '--no-open', '--port', String(port)], { env, stdio: 'ignore' });
  const agent = spawn(process.execPath, [cli, 'mcp'], { env, stdio: ['pipe', 'pipe', 'ignore'] });
  try {
    const url = `http://127.0.0.1:${port}`;
    const origin = `http://localhost:${port}`;
    const ask = async (action, body) => {
      const response = await fetch(`${url}/__pointsay/api/${action}`, { method: 'POST', body, headers: { origin: url } });
      const answer = await response.json();
      assert.ok(response.ok, answer.error);
      return answer;
    };
    for (let tries = 0; !(await fetch(url, { headers: { accept: 'text/html' } }).catch(() => undefined))?.ok; tries++) {
      assert.ok(tries < 50);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const { recording } = await ask('start', JSON.stringify({ url: origin, viewport: { width: 1, height: 1 }, languages: ['en'] }));
    const { rate, samples } = await readWav(new URL('../sounds/bakery.wav', import.meta.url));
    const began = Date.now();
    await ask(`sound?${new URLSearchParams({ recording, take: 'a', rate, began, from: 0 })}`, samples);
    // A page could hold anything, so its traces may name any address.
    const frames = ['https://evil.example/a.js', 'http://10.0.0.1/b.js', 'file:///etc/passwd', 'about://React/Server/file:///etc/passwd?1', `${origin}/src/a.js`];
    const gestures = frames.map((frame, i) => ({
      kind: 'click',
      start: began + i * 1500,
      end: began + i * 1500,
      target: { key: frame, tag: 'p', name: `p${i}`, path: 'p', page: '/', box: {}, raw: { frames: [{ url: frame, line: 1, column: 1 }] } },
    }));
    await ask('gestures', JSON.stringify({ recording, gestures }));
    const { review } = await ask('stop', JSON.stringify({ recording }));
    assert.equal(review.marks.length, frames.length);
    assert.ok(review.tokens.length > 20, 'the speech model came and works');
    await ask('send', JSON.stringify({ review: review.id }));
    const answer = new Promise(resolve => agent.stdout.once('data', resolve));
    agent.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"last_review"}}\n');
    assert.match(String(await answer), /Spoken review/);

    const asked = new Set((await readFile(env.CONNECTIONS, 'utf8')).trim().split('\n'));
    assert.deepEqual([...asked].sort(), env.ALLOWED.split(',').sort());
  } finally {
    pointsay.kill();
    agent.kill();
    site.close();
    host.closeAllConnections();
    host.close();
    await rm(work, { recursive: true, force: true });
  }
});
