/**
 * What somebody would type instead. A model gets a picture of the page with the things in numbered boxes, is told what
 * is wanted, and types one message to a coding agent that cannot see the picture.
 *   node test/agent/type.mjs APP OUT [MODEL]       needs Codex, logged in
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import playwright from 'playwright';

const [app, out] = process.argv.slice(2, 4).map(path => resolve(path));
const model = process.argv[4] ?? 'gpt-6.3-astra';
const { reviews } = JSON.parse(readFileSync(new URL('spoken.json', import.meta.url), 'utf8')).agent;
const url = 'http://localhost:5394/';
const vite = spawn('npx', ['vite', '--port', '5394', '--strictPort'], { cwd: app, stdio: 'ignore', detached: true });
while (!(await fetch(url).catch(() => undefined))?.ok) await new Promise(done => setTimeout(done, 200));
const browser = await playwright.chromium.launch();
for (const review of reviews) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url);
  const selectors = [...review.say.matchAll(/\{([^}@]+)(@[^}]*)?\}/g)].map(match => match[1]);
  await page.evaluate(
    ([at, selectors]) => {
      scrollTo({ top: document.querySelector(at).getBoundingClientRect().top + scrollY - 20, behavior: 'instant' });
      selectors.forEach((selector, i) => {
        const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
        const box = document.createElement('div');
        box.style.cssText = `position:fixed;left:${x - 4}px;top:${y - 4}px;width:${width + 8}px;height:${height + 8}px;border:3px solid red;z-index:9`;
        box.innerHTML = `<b style="position:absolute;right:100%;top:-3px;background:red;color:#fff;padding:0 5px;font:700 15px/20px sans-serif">${i + 1}</b>`;
        document.body.append(box);
      });
    },
    [review.at, selectors],
  );
  const folder = mkdtempSync(join(tmpdir(), 'typed-'));
  await page.screenshot({ path: join(folder, 'page.png') });
  await page.close();
  const prompt = `You are a web developer with your site open in a browser and a coding agent in a terminal. The picture shows what you see. The red numbered boxes are only in your head: they show what you mean, and the agent sees neither the picture nor the numbers. You want this:

${review.meant.map(wish => `- ${wish}`).join('\n')}

Type the one message you would send to the agent, as a developer in the middle of work types it: short, but so that it is clear which thing you mean. You do not have the code open, so do not name files, classes or components. Use no tools. Answer with the message and nothing else.`;
  const file = join(folder, 'message.txt');
  execFileSync('codex', ['exec', '-m', model, '-s', 'read-only', '--skip-git-repo-check', '-C', folder, '-i', join(folder, 'page.png'), '-o', file, '--', prompt], { stdio: ['ignore', 'ignore', 'ignore'] });
  const message = readFileSync(file, 'utf8').trim();
  writeFileSync(join(out, `${review.id}.typed.md`), `${message}\n`);
  console.log(`${review.id}: ${message.split(/\s+/).length} words\n${message}\n`);
}
await browser.close();
process.kill(-vite.pid);
process.exit();
