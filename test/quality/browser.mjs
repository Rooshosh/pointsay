/**
 * The whole thing, as a person would use it: a real browser with a microphone that plays the review, a real pointer,
 * and the marks in the panel at the end.   node test/quality/browser.mjs SOUNDS [tuning|held-out] [chromium|firefox|webkit]
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import playwright from 'playwright';
import { giveMicrophone } from '../tools/microphone.mjs';
import { servePage, servePointsay } from '../tools/serve.mjs';
import { movement } from './movement.mjs';
import { add, report, score } from './score.mjs';

const AT_ONCE = Number(process.env.AT_ONCE ?? 4);
const [folder, part = 'held-out', name = 'chromium'] = process.argv.slice(2);
const sets = JSON.parse(await readFile(new URL('reviews.json', import.meta.url), 'utf8'));
const { page: file, reviews } = sets[part];
const site = await servePage(new URL(`../pages/${file}`, import.meta.url));
const browser = await playwright[name].launch();

async function perform(pointsay, review) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: { no: 'nb-NO', de: 'de-DE' }[review.language] ?? 'en-US' });
  try {
    await giveMicrophone(context, join(folder, `${review.id}.wav`));
    const page = await context.newPage();
    await page.goto(pointsay.url);
    await page.locator('pointsay-ui .talk').waitFor();
    const boxes = {};
    for (const { selector } of review.points) boxes[selector] = await page.locator(selector).boundingBox();
    await page.keyboard.press('Alt+s');
    const began = await (await page.waitForFunction(() => window.microphoneBegan)).jsonValue();
    for (const { time, x, y } of movement(review, boxes, 0)) {
      const wait = began + time * 1000 - Date.now();
      if (wait > 4) await new Promise(resolve => setTimeout(resolve, wait));
      if (wait > -30) await page.mouse.move(x, y);
    }
    await new Promise(resolve => setTimeout(resolve, began + review.seconds * 1000 - Date.now()));
    const stopped = Date.now();
    await page.keyboard.press('Alt+s');
    await page.locator('pointsay-ui .panel').waitFor({ timeout: 30_000 });
    const waited = Date.now() - stopped;
    const { tokens, marks } = await page.evaluate(async () => {
      const body = JSON.stringify({ review: sessionStorage['pointsay-review'] });
      return (await (await fetch('/__pointsay/api/review', { method: 'POST', body })).json()).review;
    });
    // Marks and answers are compared as elements, so that the text of a path does not matter.
    const same = await page.evaluate(
      ([paths, selectors]) => paths.map(path => selectors.find(selector => document.querySelector(selector) === document.querySelector(path)) ?? path),
      [marks.map(mark => mark.target.path), review.points.map(point => point.selector)],
    );
    const wanted = Object.fromEntries(review.points.map(({ selector }) => [selector, selector]));
    const result = score(review, tokens, number => same[marks.findIndex(mark => mark.number === number)], wanted);
    console.log(review.id, `${result.element}/${result.word}/${result.near} of ${result.points}, ${result.extra} extra, panel after ${waited} ms`);
    return { ...result, waited };
  } finally {
    await context.close();
  }
}

const queue = [...reviews];
const results = [];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    const pointsay = await servePointsay(site.url);
    await pointsay.prepare(() => {});
    for (let review = queue.shift(); review; review = queue.shift()) results.push(await perform(pointsay, review));
    await pointsay.close();
  }),
);
const result = add(results);
const waits = results.map(({ waited }) => waited).sort((a, b) => a - b);
console.log(`${part} in ${name}: ${report(result)}`);
console.log(`From stop to panel: middle ${waits[waits.length >> 1]} ms, longest ${waits.at(-1)} ms, ${AT_ONCE} at once`);
console.log(result.misses.join('\n'));
await browser.close();
site.close();
process.exit();
