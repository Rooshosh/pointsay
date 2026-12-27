/** What the person's page, other pages and agents notice, in real browsers.   BROWSERS=chromium,firefox,webkit node --test test/browser/*.test.mjs */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { announce } from '../../dist/index.js';
import { giveMicrophone } from '../tools/microphone.mjs';
import { servePage, servePointsay } from '../tools/serve.mjs';
import { begin, end, inBrowsers, readReview, ui } from '../tools/stage.mjs';

inBrowsers(stage => {
  test('what is typed stays out of the review', async () => {
    const page = await stage.open();
    await page.locator('#mail').fill('somebody@private.example');
    await page.locator('.secret').fill('hunter2');
    await page.evaluate(() => {
      const note = document.createElement('div');
      note.contentEditable = 'true';
      note.className = 'diary';
      note.textContent = 'dear diary';
      document.querySelector('form').append(note);
    });
    await begin(page);
    for (const selector of ['#mail', '.secret', '.diary', 'form']) await page.locator(selector).click({ position: { x: 3, y: 3 } });
    await page.keyboard.type('more secrets');
    await end(page);
    const text = JSON.stringify(await readReview(page));
    assert.match(text, /input#mail/);
    assert.doesNotMatch(text, /private\.example|hunter2|dear diary|more secrets/);
    await page.context().close();
  });

  test('a waiting agent gets the review by itself, over MCP', async () => {
    const withdraw = await announce({ url: stage.pointsay.url, target: stage.site.url.origin, key: stage.pointsay.key, folder: process.cwd(), pid: process.pid });
    const agent = spawn(process.execPath, ['dist/cli.js', 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
    const lines = createInterface({ input: agent.stdout })[Symbol.asyncIterator]();
    const send = message => agent.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    const page = await stage.open();
    send({ id: 1, method: 'tools/call', params: { name: 'wait_for_review', arguments: { seconds: 25 } } });
    await begin(page);
    await page.locator('.order').click();
    await end(page);
    await page.getByText(/Your agent gets this in/).waitFor();
    const { value } = await lines.next();
    assert.match(JSON.parse(value).result.content[0].text, /# Spoken review of .*button\.order/s);
    await page.getByText('Sent to your agent').waitFor();
    lines.return();
    agent.kill();
    await withdraw();
    await page.context().close();
  });

  test('our own button is no part of the page, and neither is its empty background', async () => {
    const page = await stage.open();
    await page.locator(ui('.talk')).click();
    await page.locator(ui('.recording')).waitFor();
    await page.locator('h1').click();
    await page.mouse.click(700, 850);
    await page.locator(ui('.talk')).hover();
    await page.waitForTimeout(400);
    await page.locator(ui('.talk')).click();
    await page.locator(ui('.panel')).waitFor();
    const { marks } = await readReview(page);
    assert.deepEqual(marks.map(mark => mark.target.name), ['h1']);
    await page.context().close();
  });

  test('the page works as before: links, keys, focus and its own errors', async () => {
    const page = await stage.open();
    await page.evaluate(() => {
      window.keys = [];
      addEventListener('keydown', event => keys.push(event.key));
    });
    await begin(page);
    await page.locator('#mail').click();
    await page.keyboard.type('abc');
    assert.equal(await page.locator('#mail').inputValue(), 'abc');
    assert.deepEqual(await page.evaluate(() => keys.filter(key => key.length === 1)), ['a', 'b', 'c']);
    await page.keyboard.press('Escape');
    await page.locator(ui('.recording')).waitFor({ state: 'detached' });
    assert.deepEqual(page.failures, []);
    await page.context().close();
  });

  test('a strict page: policy, Trusted Types, styles that reach for everything', async () => {
    const strict = await servePage(new URL('../pages/strict.html', import.meta.url), (request, response) => {
      const policy = "default-src 'none'; script-src 'nonce-page' 'strict-dynamic'; style-src 'nonce-page'; require-trusted-types-for 'script'";
      response.setHeader('content-security-policy', policy);
      response.setHeader('permissions-policy', 'microphone=()');
      return false;
    });
    const behind = await servePointsay(strict.url);
    const page = await stage.open({ url: behind.url });
    await begin(page);
    await page.locator('h1').click();
    await end(page);
    assert.equal((await page.locator(ui('.talk')).boundingBox()).width, 52);
    assert.deepEqual(page.failures, []);
    await page.context().close();
    await behind.close();
    strict.close();
  });

  test('without the proxy: a script tag on the page', async () => {
    const own = await servePage(new URL('../pages/own-tag.html', import.meta.url));
    const behind = await servePointsay(own.url);
    const context = await stage.browser.newContext();
    await giveMicrophone(context);
    const page = await context.newPage();
    await page.goto(own.url.href);
    await page.addScriptTag({ url: `${behind.url}/pointsay.js` });
    await page.locator(ui('.talk')).waitFor();
    await begin(page);
    await page.locator('h1').click();
    await end(page);
    assert.match(await page.locator(ui('.thing')).innerText(), /h1/);
    await context.close();
    await behind.close();
    own.close();
  });

  test('another web page cannot read anything', async () => {
    const evil = http.createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>evil</h1>'));
    await new Promise(resolve => evil.listen(0, '127.0.0.1', resolve));
    const page = await stage.browser.newPage();
    await page.goto(`http://127.0.0.1:${evil.address().port}/`);
    const answers = await page.evaluate(async url => {
      const read = (path, options) => fetch(url + path, options).then(answer => answer.text(), () => 'refused');
      return Promise.all([read('/__pointsay/api/status', { method: 'POST', body: '{}' }), read('/__pointsay/agent/last'), read('/')]);
    }, stage.pointsay.url);
    assert.deepEqual(answers, ['refused', 'refused', 'refused']);
    await page.close();
    evil.closeAllConnections();
    evil.close();
  });
});
