/**
 * Runs a small real app behind pointsay: do the source files come out right, does hot reload still work?
 *   node test/apps/run.mjs react19-vite        (needs the network for npm; takes a minute)
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import playwright from 'playwright';
import { sourceText } from '../../dist/index.js';
import { giveMicrophone } from '../tools/microphone.mjs';
import { servePointsay } from '../tools/serve.mjs';

const name = process.argv[2];
// Another way to start the same app, such as: node test/apps/run.mjs next webpack
const script = process.argv[3]?.replace(/^--.*/, '') || 'dev';
const folder = join(process.cwd(), 'work', 'apps', name);
const again = process.argv.includes('--again'); // with what an earlier run kept
if (!again) rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
cpSync(new URL(name, import.meta.url), folder, { recursive: true });
const { url, hot, sources } = JSON.parse(readFileSync(join(folder, 'expected.json'), 'utf8'));
if (!again) execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: folder, stdio: 'ignore' });

if (await fetch(url).catch(() => undefined)) throw new Error(`Something else answers at ${url}`);
const app = spawn('npm', ['run', script], { cwd: folder, detached: true, stdio: ['ignore', 'ignore', openSync(join(folder, 'errors.txt'), 'w')], env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ASTRO_TELEMETRY_DISABLED: '1' } });
const pointsay = await servePointsay(new URL(url), { folder });
const browser = await playwright[process.env.BROWSER ?? 'chromium'].launch();
let failed = false;
const check = (what, run) => {
  try {
    run();
    console.log(`ok    ${what}`);
  } catch (error) {
    failed = true;
    console.log(`WRONG ${what}: ${error.message.split('\n').slice(0, 6).join(' ')}`);
  }
};

try {
  for (let tries = 0; ; tries++) {
    const answer = await fetch(url).catch(() => undefined);
    if (answer?.ok) break;
    if (tries > 80) throw new Error(`The app did not start: ${readFileSync(join(folder, 'errors.txt'), 'utf8').slice(0, 500)}`);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await giveMicrophone(context);
  const page = await context.newPage();
  const complaints = [];
  page.on('console', message => ['error', 'warning'].includes(message.type()) && complaints.push(message.text().slice(0, 300)));
  page.on('pageerror', error => complaints.push(error.message));
  await page.goto(pointsay.url);
  await page.locator('pointsay-ui .talk').waitFor();
  await page.waitForTimeout(500);

  await page.keyboard.press('Alt+s');
  await page.locator('pointsay-ui .recording').waitFor();
  for (const selector of Object.keys(sources)) await page.locator(selector).first().click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Alt+s');
  await page.locator('pointsay-ui .panel').waitFor({ timeout: 20_000 });
  const marks = await page.evaluate(async () => {
    const body = JSON.stringify({ review: sessionStorage['pointsay-review'] });
    return (await (await fetch('/__pointsay/api/review', { method: 'POST', body })).json()).review.marks;
  });
  if (process.argv.includes('--marks')) console.log(JSON.stringify(marks, null, 1));
  Object.entries(sources).forEach(([selector, wanted], i) => {
    const source = marks[i]?.target.source;
    const found = source && sourceText(source);
    // Safari leaves frames out of its stacks, so there the component must do.
    const component = /\((.*)\)/.exec(wanted)?.[1];
    if (process.env.BROWSER === 'webkit' && found === `in ${component}`) return console.log(`part  source of ${selector}: only ${found}`);
    check(`source of ${selector}: ${found}`, () => assert.equal(found, wanted));
  });
  if (process.argv.includes('--picture')) await page.screenshot({ path: join('work', `${name}.png`) });

  // Hot reload has to come through the proxy, and without loading the page again.
  await page.evaluate(() => (window.stillHere = true));
  const [file, before, after] = hot;
  writeFileSync(join(folder, file), readFileSync(join(folder, file), 'utf8').replace(before, after));
  await page.getByText(after).first().waitFor({ timeout: 10_000 }).catch(() => {});
  const text = await page.locator('body').innerText();
  check('hot reload shows the change', () => assert.ok(text.includes(after)));
  const kept = await page.evaluate(() => window.stillHere === true);
  if (name.startsWith('astro')) console.log(`      (${kept ? 'without' : 'with'} loading the page again)`);
  else check('hot reload without loading the page again', () => assert.ok(kept));
  check('the console is quiet', () => assert.deepEqual(complaints, []));
} catch (error) {
  failed = true;
  console.log(`WRONG ${error.message}`);
} finally {
  await browser.close();
  await pointsay.close();
  if (app.exitCode === null) process.kill(-app.pid);
  // Astro 7 may leave its server running in the background.
  spawnSync('pkill', ['-f', folder]);
  if (!process.argv.includes('--keep')) rmSync(folder, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
