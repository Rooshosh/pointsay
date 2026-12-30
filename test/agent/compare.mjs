/** Adds up what run.mjs wrote.   node test/agent/compare.mjs RESULTS.json... */
import { readFileSync } from 'node:fs';

const runs = process.argv.slice(2).flatMap(file => JSON.parse(readFileSync(file, 'utf8')));
const middle = values => values.sort((a, b) => a - b)[values.length >> 1];
for (const model of new Set(runs.map(run => run.model))) {
  for (const kind of new Set(runs.map(run => run.kind))) {
    const mine = runs.filter(run => run.model === model && run.kind === kind);
    if (!mine.length) continue;
    const wishes = mine.flatMap(run => run.wishes.map(wish => ({ ...wish, review: run.review })));
    const right = wishes.filter(({ done, alone }) => done && alone).length;
    const nothing = mine.filter(run => run.wishes.every(({ done }) => !done)).length;
    const wrong = {};
    for (const { review, wish, done, alone } of wishes) if (!done || !alone) wrong[`${review} ${wish}${done ? ', and more' : ''}`] = (wrong[`${review} ${wish}${done ? ', and more' : ''}`] ?? 0) + 1;
    console.log(`${model} | ${kind} | ${right} of ${wishes.length} right (${Math.round((right / wishes.length) * 100)} %) | nothing right in ${nothing} of ${mine.length} runs | ${middle(mine.map(({ steps }) => steps))} steps, ${middle(mine.map(({ tokens }) => tokens.input_tokens + tokens.output_tokens))} tokens`);
    console.log(`    ${Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([what, times]) => `${times} × ${what}`).join('; ')}`);
  }
}
