/**
 * The whole thing, as a person would use it: a real browser with a microphone that plays the review, a real pointer,
 * and the marks in the panel at the end.   node test/quality/browser.mjs SOUNDS [tuning|held-out] [chromium|firefox|webkit] [RESULTS]
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import playwright from 'playwright';
import { giveMicrophone } from '../tools/microphone.mjs';
import { servePage, servePointsay } from '../tools/serve.mjs';
import { movement } from './movement.mjs';
import { add, report, score } from './score.mjs';

const AT_ONCE = Number(process.env.AT_ONCE ?? 4);
const [folder, part = 'held-out', name = 'chromium', keep] = process.argv.slice(2);
const sets = JSON.parse(await readFile(new URL('reviews.json', import.meta.url), 'utf8'));
const { page: file, reviews } = sets[part];
const pages = {};
for (const page of new Set(reviews.map(review => review.page ?? file))) pages[`/${page}`] = await readFile(new URL(`../pages/${page}`, import.meta.url));
const site = await servePage(undefined, ({ url }, response) => {
  if (!(url in pages)) return false;
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pages[url]);
  return true;
});

async function perform(browser, pointsay, review) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: { no: 'nb-NO', de: 'de-DE', sv: 'sv-SE', fr: 'fr-FR', es: 'es-ES' }[review.language] ?? 'en-US' });
  try {
    await giveMicrophone(context, join(folder, `${review.id}.wav`));
    const page = await context.newPage();
    await page.goto(`${pointsay.url}/${review.page ?? file}`);
    await page.locator('pointsay-ui .talk').waitFor();
    if (review.scroll) await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), review.scroll);
    const boxes = {};
    for (const { selector } of review.points) boxes[selector] = await page.locator(selector).boundingBox();
    await page.keyboard.press('Alt+s');
    const began = await (await page.waitForFunction(() => window.microphoneBegan)).jsonValue();
    const samples = movement(review, boxes, 0);
    for (let next = 0; next < samples.length; next++) {
      const second = (Date.now() - began) / 1000;
      // A browser that is slow to move catches up with where the hand is by now, and never leaves out where it stops.
      while (samples[next + 1]?.time <= second && !samples[next].press) next++;
      const { time, x, y, press } = samples[next];
      if (time > second) await new Promise(resolve => setTimeout(resolve, (time - second) * 1000));
      await page.mouse.move(x, y);
      if (press) await page.mouse.click(x, y);
    }
    await new Promise(resolve => setTimeout(resolve, began + review.seconds * 1000 - Date.now()));
    const stopped = Date.now();
    await page.keyboard.press('Alt+s');
    await page.locator('pointsay-ui .panel').waitFor({ timeout: 30_000 });
    const waited = Date.now() - stopped;
    const { tokens, marks, maybe } = await page.evaluate(async () => {
      const body = JSON.stringify({ review: sessionStorage['pointsay-review'] });
      return (await (await fetch('/__pointsay/api/review', { method: 'POST', body })).json()).review;
    });
    // Marks and answers are compared as elements, so that the text of a path does not matter.
    const same = await page.evaluate(
      ([paths, selectors]) => paths.map(path => selectors.find(selector => document.querySelector(selector) === document.querySelector(path)) ?? path),
      [[...marks, ...maybe].map(({ target }) => target.path), review.points.map(point => point.selector)],
    );
    const wanted = Object.fromEntries(review.points.map(({ selector }) => [selector, selector]));
    const result = score(review, tokens, number => same[marks.findIndex(mark => mark.number === number)], wanted, same.slice(marks.length));
    console.log(review.id, `${result.element}/${result.word}/${result.near} of ${result.points}, ${result.wrong} wrong, panel after ${waited} ms`);
    const places = marks.map(({ number, target }) => ({ number, meant: same[marks.findIndex(mark => mark.number === number)], path: target.path, text: target.text }));
    kept.push({ id: review.id, ...result, waited, tokens, marks: places });
    return { ...result, waited };
  } finally {
    await context.close();
  }
}

const kept = [];
const queue = [...reviews];
const results = [];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    const pointsay = await servePointsay(site.url);
    await pointsay.prepare(() => {});
    // One each: Firefox slows down windows that lie behind others.
    const browser = await playwright[name].launch();
    for (let review = queue.shift(); review; review = queue.shift()) results.push(await perform(browser, pointsay, review));
    await browser.close();
    await pointsay.close();
  }),
);
const result = add(results);
const waits = results.map(({ waited }) => waited).sort((a, b) => a - b);
console.log(`${part} in ${name}: ${report(result)}`);
console.log(`From stop to panel: middle ${waits[waits.length >> 1]} ms, longest ${waits.at(-1)} ms, ${AT_ONCE} at once`);
console.log(result.misses.join('\n'));
if (keep) await writeFile(keep, JSON.stringify(kept, null, 1));
site.close();
process.exit();
