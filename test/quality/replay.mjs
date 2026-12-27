/**
 * Plays pointer movements against words that were heard before (hear.mjs), many performances of each review.
 * The browser is only asked which element lies where.   node test/quality/replay.mjs [tuning|held-out] [--tune]
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { placeMarks, RestFinder, TUNING } from '../../dist/index.js';
import { buildParts } from '../tools/parts.mjs';
import { movement } from './movement.mjs';
import { add, report, score } from './score.mjs';

const PERFORMANCES = 10;
const load = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));

/** @returns every performance with its gestures, ready for placing marks with any tuning */
export async function perform(part, performances = PERFORMANCES) {
  const { page: file, reviews } = (await load('reviews.json'))[part];
  const heard = await load(`heard-${part}.json`);
  // Reviews of one page, scrolled to one place, are played together.
  const scenes = new Map();
  for (const review of reviews) {
    const scene = JSON.stringify([review.page ?? file, review.scroll ?? 0]);
    scenes.set(scene, [...(scenes.get(scene) ?? []), review]);
  }
  const browser = await chromium.launch();
  try {
    const played = [];
    for (const [scene, reviews] of scenes) {
      const [page, scroll] = JSON.parse(scene);
      played.push(...(await performScene(browser, page, scroll, reviews, heard, performances)));
    }
    return played;
  } finally {
    await browser.close();
  }
}

async function performScene(browser, file, scroll, reviews, heard, performances) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(new URL(`../pages/${file}`, import.meta.url).href);
  await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), scroll);
  await page.evaluate(await buildParts());
  const selectors = [...new Set(reviews.flatMap(review => review.points.map(point => point.selector)))];
  const places = await page.evaluate(
    selectors =>
      selectors.map(selector => {
        const element = document.querySelector(selector);
        const { x, y, width, height } = element.getBoundingClientRect();
        return [selector, { x, y, width, height }, window.parts.pathTo(element)];
      }),
    selectors,
  );
  const boxes = Object.fromEntries(places.map(([selector, box]) => [selector, box]));
  const wanted = Object.fromEntries(places.map(([selector, , path]) => [selector, path]));

  const all = reviews.flatMap(review => Array.from({ length: performances }, (_, seed) => ({ review, samples: movement(review, boxes, seed) })));
  const targets = await page.evaluate(
    runs =>
      runs.map(run =>
        run.map(([x, y]) => {
          const hit = window.parts.elementAt(x, y);
          const element = hit && window.parts.meant(hit);
          return element && !window.parts.isBackdrop(element) ? [window.parts.pathTo(element), window.parts.isSmall(element)] : undefined;
        }),
      ),
    all.map(({ samples }) => samples.map(({ x, y }) => [x, y])),
  );
  return all.map(({ review, samples }, run) => {
    const known = new Map();
    const gestures = [];
    const finder = new RestFinder(rest => gestures.push(rest), target => target.small);
    samples.forEach(({ time, x, y, press }, i) => {
      if (!targets[run][i]) return finder.leave(time * 1000);
      const [path, small] = targets[run][i];
      if (!known.has(path)) known.set(path, { key: path, path, page: '/', small });
      finder.move(time * 1000, x, y, known.get(path));
      if (press) gestures.push({ kind: 'click', start: time * 1000, end: time * 1000, target: known.get(path) });
    });
    finder.leave(review.seconds * 1000);
    const words = heard[review.id].map(([text, start, end]) => ({ text, start, end }));
    return { review, gestures, words, wanted };
  });
}

export function measure(performances, tuning = TUNING) {
  return add(
    performances.map(({ review, gestures, words, wanted }) => {
      const { tokens, marks, maybe } = placeMarks(words, gestures, tuning);
      return score(review, tokens, number => marks.find(mark => mark.number === number).target.path, wanted, maybe.map(({ target }) => target.path));
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const part = process.argv[2] ?? 'tuning';
  const performances = await perform(part);
  const result = measure(performances);
  console.log(`${part}: ${report(result)}`);
  if (process.argv.includes('--misses')) console.log(result.misses.join('\n'));
  if (process.argv.includes('--tune')) {
    if (part !== 'tuning') throw new Error('Tuning on the held-out part would make its number worthless.');
    for (const [name, values] of Object.entries({
      clickFirst: [-200, -100, 0, 100],
      settleFirst: [0, 100, 200],
      habit: [0, 2, 4, 6],
      shortestRest: [500, 700, 900],
      shortestWay: [100, 150, 250],
      restHabit: [0.1, 0.2, 0.3, 0.5],
    })) {
      for (const value of values) console.log(name, value, report(measure(performances, { ...TUNING, [name]: value })));
    }
  }
}
