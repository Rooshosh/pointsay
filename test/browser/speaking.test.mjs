/** Sound in, right marks out, in real browsers.   BROWSERS=chromium,firefox,webkit node --test test/browser/*.test.mjs */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { toText } from '../../dist/index.js';
import { servePointsay } from '../tools/serve.mjs';
import { begin, end, inBrowsers, point, readReview, ui, until } from '../tools/stage.mjs';

/** "Okay, so I think we should make this button a lot bigger, and then this heading, that is way too heavy. Can we ..." */
const SOUND = fileURLToPath(new URL('../sounds/bakery.wav', import.meta.url));
/** When "this button", "this heading" and "that one" are said, from test/quality/reviews.json. */
const SAID = { button: 2.44, heading: 3.94, bun: 6.85, end: 9.4 };

inBrowsers(stage => {
  test('sound in, right marks out, and nothing leaves the computer', async () => {
    const page = await stage.open({ sound: SOUND });
    await begin(page);
    await point(page, '.order', SAID.button);
    await point(page, 'h1', SAID.heading);
    await point(page, '.card.bun svg', SAID.bun);
    await until(page, SAID.end);
    await end(page);
    const { marks, tokens } = await readReview(page);
    assert.deepEqual(marks.map(mark => mark.target.name), ['button.order', 'h1', 'svg'], toText(tokens));
    assert.match(toText(tokens), /button/i);
    const strangers = page.requested.filter(url => !url.startsWith(stage.pointsay.url) && !/^(data|blob):/.test(url));
    assert.deepEqual(strangers, []);
    await page.context().close();
  });

  test('a recording goes on over a page load', async () => {
    const page = await stage.open({ sound: SOUND });
    await begin(page);
    await point(page, '.order', SAID.button);
    await until(page, 3.4);
    await page.locator('nav a[href="/about"]').dblclick();
    await page.waitForURL('**/about');
    // Firefox and WebKit let sound start again by itself only for a real microphone. With this one they want a press.
    await page.locator(ui('.recording')).or(page.getByText('Click anywhere')).waitFor();
    const alone = await page.locator(ui('.recording')).count();
    if (!alone) await page.locator('.lead').click();
    await page.locator(ui('.recording')).waitFor();
    await point(page, '.card.bun svg', SAID.bun);
    await until(page, SAID.end);
    await end(page);
    const { marks, tokens } = await readReview(page);
    const found = marks.map(({ target }) => `${target.name} on ${target.page}`);
    const all = ['button.order on /', 'a on /', 'svg on /about'];
    assert.deepEqual(found, all, toText(tokens));
    assert.match(toText(tokens), alone ? /bigger.*below/is : /Okay.*below/is);
    await page.context().close();
  });

  test('what is said while the page is too busy to send it is not lost when the page is left, but for the last moment', async () => {
    const page = await stage.open({ sound: SOUND });
    await begin(page);
    await until(page, 2.9);
    // A second and a half of sound more than was sent, and then the page is gone.
    await page.evaluate(() => {
      const until = performance.now() + 1500;
      while (performance.now() < until);
      setTimeout(() => (location.href = '/about'));
    });
    await page.waitForURL('**/about');
    await page.locator(ui('.recording')).or(page.getByText('Click anywhere')).waitFor();
    if (!(await page.locator(ui('.recording')).count())) await page.locator('.lead').click();
    await page.locator(ui('.recording')).waitFor();
    await end(page);
    // On a slow machine the browser has not handed over its last half second by then, and "bigger" can be gone.
    assert.match(toText((await readReview(page)).tokens), /button a lot/i);
    await page.context().close();
  });

  test('taken for the wrong language, it can be heard again as the right one', async () => {
    const page = await stage.open({ sound: SOUND });
    await page.evaluate(() => localStorage.setItem('pointsay-language', 'de'));
    await begin(page);
    await until(page, 3.4); // in the pause before the next word: half a word changes what is heard before it
    await end(page);
    assert.equal(await page.getByLabel('Language spoken').inputValue(), 'de');
    await page.getByLabel('Language spoken').selectOption('en');
    await page.getByText('Writing it down again').waitFor({ state: 'detached' });
    await page.locator(ui('.panel')).waitFor();
    assert.equal(await page.getByLabel('Language spoken').inputValue(), 'en');
    const { language, tokens } = await readReview(page);
    assert.equal(language, 'en');
    // Not "button": the model hears "a spot in" there about once in fifty times, and this is about the language.
    assert.match(toText(tokens), /I think we should make/);
    assert.equal(await page.evaluate(() => localStorage['pointsay-language']), 'en');
    await page.context().close();
  });

  test('what was said is not lost when the speech model cannot be fetched at first', async () => {
    const home = process.env.POINTSAY_MODELS;
    const empty = await mkdtemp(join(tmpdir(), 'pointsay-'));
    process.env.POINTSAY_MODELS = empty;
    process.env.HF_ENDPOINT = 'http://127.0.0.1:9';
    const offline = await servePointsay(stage.site.url);
    try {
      const page = await stage.open({ sound: SOUND, url: offline.url });
      await begin(page);
      await point(page, '.order', SAID.button);
      await until(page, 3.4);
      await page.keyboard.press('Alt+s');
      await page.getByText('Press the button to try again').waitFor();
      if (home) process.env.POINTSAY_MODELS = home;
      else delete process.env.POINTSAY_MODELS;
      await page.locator(ui('.talk')).click();
      await page.locator(ui('.panel')).waitFor({ timeout: 20_000 });
      assert.match(toText((await readReview(page)).tokens), /button/);
      await page.context().close();
    } finally {
      delete process.env.HF_ENDPOINT;
      if (home) process.env.POINTSAY_MODELS = home;
      await offline.close();
      await rm(empty, { recursive: true, force: true });
    }
  });

  test('the panel: correct a word, remove a mark, copy', async () => {
    const page = await stage.open({ sound: SOUND });
    await begin(page);
    await page.locator('.order').click();
    await page.locator('h1').click();
    await until(page, 3);
    await end(page);
    const word = page.locator(ui('.word')).first();
    const before = await word.textContent();
    await word.click();
    await page.keyboard.type('Corrected');
    await page.keyboard.press('Enter');
    await page.locator(ui('.thing')).nth(1).hover();
    await page.getByLabel('Remove mark 2').click();
    assert.equal(await page.locator(ui('.thing')).count(), 1);
    assert.equal(await page.locator(ui('.frame')).count(), 1);
    // The clipboard itself is out of reach in some browsers, so look at what is handed to it.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => void (window.copied = text) }, configurable: true });
    });
    await page.getByText('Copy for your agent').click();
    await page.getByText('Copied').waitFor();
    const copied = await page.evaluate(() => window.copied);
    assert.match(copied, /Corrected/);
    assert.ok(!copied.includes(before), copied);
    assert.match(copied, /\[1\] button\.order "Order for tomorrow"/);
    assert.doesNotMatch(copied, /\[2\]/);
    const { marks } = await readReview(page);
    assert.equal(marks.length, 1);
    await page.context().close();
  });
});
