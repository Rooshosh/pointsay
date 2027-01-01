/** The demo page on its own: no server of ours behind it, only files. Fetches the speech model from Hugging Face. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';
import { giveMicrophone } from '../tools/microphone.mjs';
import { begin, point, until, ui } from '../tools/stage.mjs';

/** "… make this button a lot bigger, and then this heading, that is way too heavy. Can we …" */
const SOUND = fileURLToPath(new URL('../sounds/bakery.wav', import.meta.url));
const SAID = { button: 2.44, heading: 3.94, picture: 6.85, end: 9.4 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };

for (const name of (process.env.BROWSERS ?? 'chromium').split(',')) {
  describe(name, () => {
    let browser, server, address;
    before(async () => {
      server = createServer(async (request, response) => {
        // Below a folder, as on GitHub's pages.
        const file = new URL(request.url, 'http://x').pathname.replace(/^\/pointsay\//, '') || 'index.html';
        const content = await readFile(new URL(`../../.demo/${file}`, import.meta.url)).catch(() => undefined);
        response.writeHead(content ? 200 : 404, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(content);
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      address = `http://localhost:${server.address().port}/pointsay/`;
      browser = await playwright[name].launch();
    });
    after(async () => {
      await browser?.close();
      server?.close();
    });

    test('a visitor talks, points and gets what an agent would get', { timeout: 120_000 }, async () => {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
      await giveMicrophone(page.context(), SOUND);
      const failures = [];
      const asked = new Set();
      page.on('pageerror', error => failures.push(error.message));
      page.on('response', response => response.status() >= 400 && failures.push(`${response.status()} ${response.url()}`));
      page.on('request', request => asked.add(new URL(request.url()).hostname));
      await page.goto(address);
      await page.locator('h1').waitFor();
      assert.deepEqual([...asked], ['localhost'], 'nothing is fetched for somebody who only looks');

      await begin(page);
      await point(page, '.hero .button', SAID.button);
      await point(page, 'h1', SAID.heading);
      await point(page, '.card .button', SAID.picture);
      await until(page, SAID.end);
      const stopped = Date.now();
      await page.locator(ui('.talk')).click();
      await page.locator(ui('.panel')).waitFor({ timeout: 90_000 });
      console.log(`${name}: the text was there ${((Date.now() - stopped) / 1000).toFixed(1)} s after the end`);

      // What the button copies. Not every browser lets a test read the clipboard.
      await page.evaluate(() => (navigator.clipboard.writeText = async text => void (window.copied = text)));
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
      await page.getByText('Copy for your agent').click();
      await page.waitForFunction(() => window.copied);
      const text = await page.evaluate(() => window.copied);
      assert.match(text, /button/i);
      assert.match(text, /src\/Hero\.jsx:\d+/);
      assert.match(text, /src\/Button\.jsx:\d+/);
      assert.match(text, /^\[3\] .*"Choose"\n.*src\/Button\.jsx:\d+.*, used in src\/Services\.jsx:\d+/m);
      assert.deepEqual(failures, []);
      assert.ok([...asked].every(host => /^localhost$|huggingface\.co$|\.hf\.co$/.test(host)), [...asked].join(' '));
    });
  });
}
