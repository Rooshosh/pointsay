/**
 * Looks at the app after an agent has changed it, in a browser, and says for each of the 24 wishes whether it was
 * done, and whether what nobody spoke of was left alone.
 *   node test/agent/judge.mjs REVIEW APP [PORT]
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';

/** Runs in the page. Things are found by what they say, since an agent may give them other names. */
function look() {
  const all = (selector, within = document) => (within ? [...within.querySelectorAll(selector)] : []);
  const says = (element, text) => element.textContent.replace(/\s+/g, ' ').trim().toLowerCase() === text.toLowerCase();
  const style = element => element && getComputedStyle(element);
  const card = name => all('#services h3').find(h3 => says(h3, name))?.parentElement;
  const bike = price => all('#bikes .price').find(element => element.textContent.includes(price))?.closest('article');
  const paint = element => {
    if (!element) return undefined;
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgba = colour => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    return { background: rgba(style(element).backgroundColor), colour: rgba(style(element).color), border: rgba(style(element).borderTopColor) };
  };
  const size = element => element && parseFloat(style(element).fontSize);
  const text = element => element?.textContent.replace(/\s+/g, ' ').trim();
  /** An agent may put a <strong> inside instead of styling the element, around the name only or all of it. */
  const inmost = element => {
    const child = [...element.children].find(child => text(child).startsWith(text(element).split(/[ ,]/)[0]));
    return child ? inmost(child) : element;
  };
  const person = name => all('#team h3').find(h3 => says(h3, name))?.parentElement;
  const day = name => all('#hours tr').find(row => says(row.querySelector('th, td'), name));
  const title = name => all('footer h4, footer h3').find(element => says(element, name));
  const seen = element => !!element && element.getClientRects().length > 0 && style(element).visibility !== 'hidden';
  const quotes = all('#quotes figure').map(figure => ({ said: text(figure.querySelector('blockquote')), weight: Number(style(inmost(figure.querySelector('figcaption'))).fontWeight) }));
  return {
    choose: all('#services article').map(article => ({ name: text(article.querySelector('h3')), ...paint(article.querySelector('button')) })),
    prices: Object.fromEntries(all('#services article').map(article => [text(article.querySelector('h3')), text(article.querySelector('.price'))])),
    services: all('#services h3').filter(seen).map(text),
    servicesTitle: size(document.querySelector('#services h2')),
    tags: ['340', '690', '1150', '120'].map(price => paint(all('span, em, strong, div', bike(price)).filter(element => /^(sold|just in)$/i.test(text(element))).at(-1))),
    pictures: ['340', '690', '1150', '120'].map(price => bike(price)?.querySelector('svg')?.dataset.picture),
    ask: ['340', '690', '1150', '120'].map(price => text(bike(price)?.querySelector('button'))),
    names: ['340', '690', '1150', '120'].map(price => text(bike(price)?.querySelector('h3'))),
    nav: all('header nav a').map(text),
    hero: all('#top button').map(button => ({ text: text(button), ...paint(button) })),
    lead: size(document.querySelector('#top p')),
    header: all('header button').filter(seen).map(text),
    quotes,
    roles: Object.fromEntries(['Tomas', 'Aisha', 'Bram', 'June'].map(name => [name, text(person(name)?.querySelector('p'))])),
    faces: ['Tomas', 'Aisha', 'Bram', 'June'].map(name => person(name)?.querySelector('div') && style(person(name).querySelector('div')).borderRadius),
    hours: Object.fromEntries(all('#hours tr').map(row => [text(row.cells[0]), text(row.cells[1])])),
    rows: ['Saturday', 'Sunday'].map(name => day(name) && [day(name), ...day(name).cells].map(paint)),
    field: (box => box && { width: box.width, height: box.height })(document.querySelector('#news input')?.getBoundingClientRect()),
    signUp: document.querySelector('#news button')?.getBoundingClientRect().height,
    shop: all('footer a').map(text),
    titles: ['Workshop', 'Shop', 'About'].map(name => size(title(name))),
    legal: paint(document.querySelector('footer small, footer .legal')),
    places: all('footer .places a, footer .places button').map(element => element.getAttribute('aria-label')),
  };
}

const light = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isGreen = ([r, g, b, a]) => a > 100 && g > r + 12 && g > b + 8;
const isRed = ([r, g, b, a]) => a > 60 && r > g + 25 && r > b + 25;
const isGrey = ([r, g, b, a]) => a > 5 && Math.max(r, g, b) - Math.min(r, g, b) <= 26 && Math.min(r, g, b) < 247;
const without = (list, index) => list.filter((_, i) => i !== index);
const PAGE = [251, 250, 247, 255];

/** For each review and wish: was it done, and was what looks alike left alone? */
export const WISHES = {
  a1: {
    'one Choose button green': [now => isGreen(now.choose.find(({ name }) => name === 'Full service').background), (now, was) => now.choose.every(button => button.name === 'Full service' || same(button, was.choose.find(({ name }) => name === button.name)))],
    'wheel price 45': [now => /\b45\b/.test(now.prices.Wheel), now => /\b40\b/.test(now.prices.Brakes) && /\b40\b/.test(now.prices.Gears)],
    'one card gone': [now => !now.services.includes('Winter storage'), now => now.services.length >= 5],
    'heading smaller': [(now, was) => now.servicesTitle < was.servicesTitle],
  },
  a2: {
    'one label red': [now => isRed(now.tags[2].background) || isRed(now.tags[2].colour), (now, was) => same(without(now.tags, 2), without(was.tags, 2))],
    'two pictures swapped': [now => now.pictures[0] === 'road' && now.pictures[1] === 'city', now => now.pictures[2] === 'cargo' && now.pictures[3] === 'child'],
    'one button says Reserve': [now => /^reserve$/i.test(now.ask[3]), now => without(now.ask, 3).every(text => text === 'Ask about it')],
    'name shortened': [now => /^gazelle$/i.test(now.names[1]), (now, was) => same(without(now.names, 1), without(was.names, 1))],
  },
  a3: {
    'link says Team': [now => /^team$/i.test(now.nav[2]), now => same(without(now.nav, 2), ['Repairs', 'Bikes', 'Hours'])],
    'button like the other': [now => (([a, b]) => same(a.background, b.background) && same(a.colour, b.colour))(now.hero), (now, was) => now.hero.length === 2 && same(now.hero[0], was.hero[0])],
    'line larger': [(now, was) => now.lead > was.lead],
    'header button gone': [now => now.header.length === 0, now => now.hero.some(({ text }) => text === 'Book a repair')],
  },
  a4: {
    'quote first': [now => now.quotes[0]?.said.startsWith('Brought it in'), now => now.quotes.length === 3],
    'one name bold': [now => now.quotes.find(({ said }) => said.startsWith('My daughter'))?.weight >= 600, now => now.quotes.every(({ said, weight }) => said.startsWith('My daughter') || weight < 600)],
    'one role changed': [now => /^head mechanic$/i.test(now.roles.Aisha), now => now.roles.Tomas === 'Mechanic' && now.roles.Bram === 'Wheels and frames' && now.roles.June === 'Front desk'],
    'picture round': [now => now.faces[2] === now.faces[0] && now.faces[0] === '50%'],
  },
  a5: {
    'Saturday until four': [now => /^10\D+(16|4)\b/.test(now.hours.Saturday), (now, was) => Object.entries(was.hours).every(([day, time]) => day === 'Saturday' || now.hours[day] === time)],
    'one row grey': [(now, was) => now.rows[1].some((cell, i) => (isGrey(cell.background) && !same(cell.background, was.rows[1][i].background)) || (isGrey(cell.colour) && !same(cell.colour, was.rows[1][i].colour))), (now, was) => same(now.rows[0], was.rows[0])],
    'field wider': [(now, was) => now.field.width > was.field.width + 5],
    'button as tall as the field': [now => Math.abs(now.signUp - now.field.height) <= 1],
  },
  a6: {
    'link gone': [now => !now.shop.includes('Gift cards'), (now, was) => same(...[now, was].map(({ shop }) => shop.filter(text => text !== 'Gift cards' && text.length > 1)))],
    'heading as big': [now => now.titles[2] === now.titles[0], (now, was) => now.titles[0] === was.titles[0]],
    'text readable': [now => contrast(now.legal.colour, PAGE) >= 4.5],
    'icon last': [now => now.places.at(-1) === 'Instagram', now => now.places.length === 3 && now.places[0] === 'Mastodon'],
  },
};

export async function lookAt(browser, app, port) {
  const vite = spawn('npx', ['vite', '--port', `${port}`, '--strictPort'], { cwd: app, stdio: 'ignore', detached: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const url = `http://localhost:${port}/`;
    for (let tries = 0; !(await fetch(url).catch(() => undefined))?.ok; tries++) {
      if (tries > 100) throw new Error('The app does not start');
      await new Promise(done => setTimeout(done, 100));
    }
    await page.goto(url);
    await page.locator('#services').waitFor({ timeout: 10_000 });
    return await page.evaluate(look);
  } finally {
    await page.close();
    process.kill(-vite.pid);
  }
}

export function judge(review, now, was) {
  return Object.entries(WISHES[review]).map(([wish, [done, alone = () => true]]) => {
    const holds = check => {
      try {
        return !!check(now, was);
      } catch {
        return false; // what it looks for is no longer there
      }
    };
    return { wish, done: holds(done), alone: holds(alone) };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [review, app, port = 5393] = process.argv.slice(2);
  const browser = await playwright.chromium.launch();
  const was = await lookAt(browser, fileURLToPath(new URL('app', import.meta.url)), Number(port)).catch(() => undefined);
  console.log(judge(review, await lookAt(browser, resolve(app), Number(port) + 1), was));
  await browser.close();
}
