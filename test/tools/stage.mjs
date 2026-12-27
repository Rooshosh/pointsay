/** What every browser test needs: a browser, a page to talk about, and pointsay in front of it. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe } from 'node:test';
import playwright from 'playwright';
import { giveMicrophone } from './microphone.mjs';
import { servePage, servePointsay } from './serve.mjs';

export const ui = selector => `pointsay-ui ${selector}`;

/**
 * Runs the tests in every browser named in BROWSERS, such as chromium,firefox,webkit.
 * Firefox needs a sound card; test/tools/speakers.sh gives it a silent one.
 */
export function inBrowsers(tests) {
  for (const name of (process.env.BROWSERS ?? 'chromium').split(',')) {
    describe(name, () => {
      const stage = new Stage(name);
      before(() => stage.set());
      after(() => stage.clear());
      tests(stage);
    });
  }
}

class Stage {
  constructor(name) {
    this.name = name;
  }

  async set() {
    this.home = await mkdtemp(join(tmpdir(), 'pointsay-'));
    process.env.POINTSAY_HOME = this.home;
    this.browser = await playwright[this.name].launch();
    this.site = await servePage();
    this.pointsay = await servePointsay(this.site.url);
    await this.pointsay.prepare(() => {});
  }

  async clear() {
    await this.browser?.close();
    await this.pointsay?.close();
    this.site?.close();
    await rm(this.home, { recursive: true, force: true });
  }

  async open({ sound, url = this.pointsay.url } = {}) {
    const context = await this.browser.newContext({ viewport: { width: 1440, height: 900 } });
    context.setDefaultTimeout(10_000);
    await giveMicrophone(context, sound);
    const page = await context.newPage();
    page.requested = [];
    page.failures = [];
    page.on('request', request => page.requested.push(request.url()));
    page.on('pageerror', error => page.failures.push(error.message));
    await page.goto(url);
    return page;
  }
}

export async function begin(page) {
  await page.locator(ui('.talk')).waitFor();
  await page.keyboard.press('Alt+s');
  await page.locator(ui('.recording')).waitFor();
}

export async function end(page) {
  await page.keyboard.press('Alt+s');
  const failed = page.locator(ui('.note.bad'));
  // WebKit on GitHub's machines needs up to 20 s for a review in two parts.
  await page.locator(ui('.panel')).or(failed).waitFor({ timeout: 45_000 });
  if (await failed.count()) throw new Error(`pointsay says: ${await failed.innerText()}`);
}

/** @returns the review that the panel shows */
export function readReview(page) {
  return page.evaluate(async () => {
    const body = JSON.stringify({ review: sessionStorage['pointsay-review'] });
    return (await (await fetch('/__pointsay/api/review', { method: 'POST', body })).json()).review;
  });
}

/** Waits for a moment of the sound that the microphone plays. */
export async function until(page, second) {
  await page.waitForFunction(() => sessionStorage.microphoneBegan);
  const began = await page.evaluate(() => Number(sessionStorage.microphoneBegan));
  await page.waitForTimeout(Math.max(0, began + second * 1000 - Date.now()));
}

/** Moves so that the pointer settles at that moment, and clicks. */
export async function point(page, selector, second) {
  const { x, y, width, height } = await page.locator(selector).first().boundingBox();
  await until(page, second - 0.2);
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 10 });
  await page.mouse.click(x + width / 2, y + height / 2);
}
