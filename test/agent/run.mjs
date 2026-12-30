/**
 * Gives each review to a coding agent in a fresh copy of the app, and judges the page afterwards.
 *   node test/agent/run.mjs APP MESSAGES RESULTS.json MODEL [TIMES] [AT_ONCE]       needs Codex, logged in
 * MESSAGES holds a1.pointsay.md, a1.dictated.md (the same words without the marks), a1.typed.md and so on.
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import playwright from 'playwright';
import { judge, lookAt, WISHES } from './judge.mjs';

const [app, messages, results] = process.argv.slice(2, 5).map(path => resolve(path));
const [model, times = 1, atOnce = 4] = process.argv.slice(5);
const KINDS = process.env.KINDS?.split(',') ?? ['pointsay', 'dictated', 'typed'];
const ASK = 'Make the changes asked for below in this project, a small website. You cannot ask back. Do not start a server or a browser.\n\n';

const done = existsSync(results) ? JSON.parse(readFileSync(results, 'utf8')) : [];
const has = job => done.some(result => ['model', 'review', 'kind', 'time'].every(key => result[key] === job[key]));
const queue = Array.from({ length: Number(times) }, (_, time) => Object.keys(WISHES).flatMap(review => KINDS.map(kind => ({ model, review, kind, time })))).flat().filter(job => !has(job));
const browser = await playwright.chromium.launch();
const was = await lookAt(browser, app, 5400);

function ask(folder, prompt) {
  return new Promise((resolve, reject) => {
    const agent = spawn('codex', ['exec', '--json', '-m', model, '-s', 'workspace-write', '--skip-git-repo-check', '--ephemeral', '-C', folder, '--', prompt], { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    agent.stdout.on('data', data => (text += data));
    agent.on('close', () => {
      const events = text.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
      const end = events.find(({ type }) => type === 'turn.completed');
      if (!end) return reject(new Error(events.at(-1)?.error?.message ?? 'no answer'));
      const items = events.filter(({ type }) => type === 'item.completed').map(({ item }) => item);
      resolve({ usage: end.usage, steps: items.filter(({ type }) => type !== 'agent_message' && type !== 'reasoning').length, answer: items.findLast(({ type }) => type === 'agent_message')?.text });
    });
  });
}

await Promise.all(
  Array.from({ length: Number(atOnce) }, async (_, lane) => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const folder = mkdtempSync(join(tmpdir(), 'harbour-'));
      try {
        cpSync(app, folder, { recursive: true, filter: path => !path.includes('node_modules') });
        symlinkSync(join(app, 'node_modules'), join(folder, 'node_modules'));
        const began = Date.now();
        const { usage, steps, answer } = await ask(folder, ASK + readFileSync(join(messages, `${job.review}.${job.kind}.md`), 'utf8'));
        const seconds = Math.round((Date.now() - began) / 1000);
        const { stdout: diff } = spawnSync('diff', ['-ru', 'src', join(folder, 'src')], { cwd: app, encoding: 'utf8' });
        let now = {}; // stays so when the agent broke the page
        let fault;
        for (let tries = 0; tries < 3 && !now.nav; tries++) now = await lookAt(browser, folder, 5401 + lane).catch(error => ((fault = error.message), {}));
        if (!now.nav) console.log(job.review, job.kind, job.time, `the page does not load: ${fault}`);
        const wishes = judge(job.review, now, was);
        done.push({ ...job, seconds, steps, tokens: usage, wishes, answer });
        writeFileSync(results, `${JSON.stringify(done, null, 1)}\n`);
        appendFileSync(`${results}.seen`, `${JSON.stringify({ ...job, now, was, diff })}\n`); // to judge again without asking again
        if (diff && JSON.stringify(now) === JSON.stringify(was)) console.log(job.review, job.kind, job.time, 'files changed, the page did not');
        if (!diff) console.log(job.review, job.kind, job.time, 'no file changed');
        const wrong = wishes.filter(wish => !wish.done || !wish.alone).map(({ wish, done }) => `${done ? 'too much' : 'not done'}: ${wish}`);
        console.log(job.review, job.kind, job.time, `${seconds} s, ${steps} steps`, wrong.join('; ') || 'all right');
      } catch (error) {
        console.log(job.review, job.kind, job.time, `FAILED ${error.message}`);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  }),
);
await browser.close();
for (const kind of KINDS) {
  const mine = done.filter(result => result.model === model && result.kind === kind);
  const all = mine.flatMap(({ wishes }) => wishes);
  const middle = values => values.sort((a, b) => a - b)[values.length >> 1];
  console.log(`${model} ${kind}: ${all.filter(({ done, alone }) => done && alone).length} of ${all.length} right, ${all.filter(({ done, alone }) => done && !alone).length} done but with something else changed; ${middle(mine.map(({ seconds }) => seconds))} s, ${middle(mine.map(({ steps }) => steps))} steps`);
}
process.exit();
