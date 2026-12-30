/**
 * Gives the six reviews in spoken.json as a person would: a real browser, a microphone that plays the voice, a pointer
 * that clicks, and pointsay in front of the app. Writes what an agent would get.
 *   node test/agent/record.mjs SOUNDS APP OUT [REVIEW]       APP is a copy of test/agent/app after npm install
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import playwright from 'playwright';
import { toMarkdown, toText } from '../../dist/index.js';
import { movement } from '../quality/movement.mjs';
import { giveMicrophone } from '../tools/microphone.mjs';
import { servePointsay } from '../tools/serve.mjs';

const [sounds, app, out] = process.argv.slice(2, 5).map(path => resolve(path));
const only = process.argv[5];
const PORT = 5391;
const { reviews } = JSON.parse(await readFile(join(sounds, 'reviews.json'), 'utf8')).agent;
await mkdir(out, { recursive: true });
const vite = spawn('npx', ['vite', '--port', `${PORT}`, '--strictPort'], { cwd: app, stdio: 'ignore', detached: true });
const url = new URL(`http://localhost:${PORT}/`);
while (!(await fetch(url).catch(() => undefined))?.ok) await new Promise(done => setTimeout(done, 200));
const pointsay = await servePointsay(url, { folder: app });
await pointsay.prepare(() => {});
const browser = await playwright.chromium.launch();

try {
  for (const review of reviews.filter(({ id }) => !only || only === id)) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
    await giveMicrophone(context, join(sounds, `${review.id}.wav`));
    const page = await context.newPage();
    await page.goto(pointsay.url);
    await page.locator('pointsay-ui .talk').waitFor();
    await page.evaluate(at => scrollTo({ top: document.querySelector(at).getBoundingClientRect().top + scrollY - 20, behavior: 'instant' }), review.at);
    const boxes = {};
    for (const { selector } of review.points) {
      const box = (boxes[selector] = await page.locator(selector).boundingBox());
      if (box.y < 0 || box.y + box.height > 900) throw new Error(`${review.id}: ${selector} is not in view`);
    }
    await page.keyboard.press('Alt+s');
    const began = await (await page.waitForFunction(() => window.microphoneBegan)).jsonValue();
    for (const { time, x, y, press } of movement(review, boxes, 0)) {
      const wait = began + time * 1000 - Date.now();
      if (wait < -30 && !press) continue; // the hand is further by now
      if (wait > 0) await new Promise(done => setTimeout(done, wait));
      await page.mouse.move(x, y);
      if (press) await page.mouse.click(x, y);
    }
    await new Promise(done => setTimeout(done, began + review.seconds * 1000 - Date.now()));
    await page.keyboard.press('Alt+s');
    await page.locator('pointsay-ui .panel').waitFor({ timeout: 30_000 });
    const heard = await page.evaluate(async () => {
      const body = JSON.stringify({ review: sessionStorage['pointsay-review'] });
      return (await (await fetch('/__pointsay/api/review', { method: 'POST', body })).json()).review;
    });
    await writeFile(join(out, `${review.id}.pointsay.md`), toMarkdown(heard).replace(/^(# Spoken review of )\S+/, `$1${url}`));
    await writeFile(join(out, `${review.id}.dictated.md`), `${toText(heard.tokens.filter(token => 'word' in token))}\n`);
    console.log(review.id, `${heard.marks.length} marks of ${review.points.length}`, heard.marks.map(mark => mark.target.name).join(', '));
    await context.close();
  }
} finally {
  await browser.close();
  await pointsay.close();
  process.kill(-vite.pid);
}
process.exit();
