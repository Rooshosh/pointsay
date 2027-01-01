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
    const withdraw = await announce({ url: stage.pointsay.url, target: stage.site.url.origin, key: stage.pointsay.key, folder: process.cwd(), pid: process.pid, version: '0', started: Date.now() });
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

  test('what lies under the note beside our button can be seen and marked', async () => {
    const page = await stage.open();
    await page.evaluate(() => {
      const icon = document.createElement('button');
      icon.className = 'under';
      icon.style.cssText = 'position: fixed; right: 120px; bottom: 34px; width: 24px; height: 24px';
      document.body.append(icon);
    });
    await begin(page);
    const note = page.locator(ui('.note'));
    await note.getByText('Click what you mean').waitFor();
    const box = await page.locator('.under').boundingBox();
    const cover = await note.boundingBox();
    assert.ok(cover.x < box.x && cover.x + cover.width > box.x + box.width, 'the note covers it');
    await page.mouse.move(box.x + 12, box.y + 12);
    await page.waitForFunction(note => getComputedStyle(note).opacity < 0.2, await note.elementHandle());
    await page.mouse.click(box.x + 12, box.y + 12);
    await page.mouse.move(300, 300);
    await page.waitForFunction(note => getComputedStyle(note).opacity > 0.9, await note.elementHandle());
    await end(page);
    assert.deepEqual((await readReview(page)).marks.map(mark => mark.target.name), ['button.under']);
    await page.context().close();
  });

  test('one click marks and does nothing else, a double-click also opens or presses', async () => {
    const page = await stage.open();
    await page.evaluate(() => {
      window.heard = [];
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
        addEventListener(type, event => heard.push(type), true);
        document.addEventListener(type, () => heard.push(type));
      }
      const box = document.createElement('label');
      box.className = 'agree';
      box.innerHTML = '<input type="checkbox"> I agree';
      document.querySelector('form').append(box);
    });
    await begin(page);
    await page.locator('.order').click();
    await page.locator('.agree').click();
    await page.locator('nav a[href="/about"]').click();
    await page.getByText('Marked. Double-click opens or presses it').waitFor();
    assert.equal(await page.locator(ui('.caught')).count(), 3);
    await page.waitForTimeout(300);
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.locator('.agree input').isChecked(), false);
    assert.deepEqual(await page.evaluate(() => heard), []);

    // Keys are not clicks.
    await page.locator('.agree input').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.agree input').isChecked(), true);
    await page.waitForTimeout(600);
    await page.locator('.agree').dblclick();
    assert.equal(await page.locator('.agree input').isChecked(), false);
    await end(page);
    const { marks } = await readReview(page);
    assert.deepEqual(marks.map(mark => mark.target.name), ['button.order', 'label.agree', 'a']);

    // Afterwards the page is as it was.
    await page.locator('nav a[href="/about"]').click();
    await page.waitForURL('**/about');
    await page.context().close();
  });

  test('a finger marks what it taps and nothing it only scrolls from', async () => {
    const page = await stage.open();
    await begin(page);
    const finger = (...types) =>
      page.evaluate(types => {
        const { x, y } = document.querySelector('h1').getBoundingClientRect();
        const how = { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: x + 5, clientY: y + 5 };
        for (const type of types) document.querySelector('h1').dispatchEvent(new PointerEvent(type, how));
      }, types);
    await finger('pointerdown', 'pointercancel');
    await page.waitForTimeout(100);
    assert.equal(await page.locator(ui('.caught')).count(), 0);
    await finger('pointerdown', 'pointerup');
    await page.locator(ui('.caught')).waitFor();
    assert.equal(await page.locator(ui('.caught')).count(), 1);
    await page.context().close();
  });

  test('selected text is a mark, and circling or resting is not', async () => {
    const page = await stage.open();
    await begin(page);
    const lead = await page.locator('.lead').boundingBox();
    await page.mouse.move(lead.x + 5, lead.y + 12);
    await page.mouse.down();
    await page.mouse.move(lead.x + 120, lead.y + 12, { steps: 5 });
    await page.mouse.up();
    const price = await page.locator('.card.rye h3').boundingBox();
    for (let i = 0; i < 50; i++) {
      await page.mouse.move(price.x + 40 + 25 * Math.cos(i / 3), price.y + 12 + 8 * Math.sin(i / 3));
      await page.waitForTimeout(16);
    }
    await page.locator('.card.loaf h3').hover();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(ui('.caught')).count(), 1);
    await end(page);
    const { marks } = await readReview(page);
    assert.deepEqual(marks.map(mark => mark.target.name), ['p.lead']);
    assert.match(marks[0].target.selected, /^Baked every/);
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
