/**
 * What would pointsay make of recordings of your own? Prints totals only, so that they can stay private.
 *   node test/quality/own.mjs FILE...
 * Each FILE is one session: { "samples": [[milliseconds, x, y, "what is there"], ...], "words": [["word", start, end], ...] }
 * Clicks are left out, since there is nothing to find out about them.
 */
import { readFile } from 'node:fs/promises';
import { placeMarks, RestFinder, TUNING } from '../../dist/index.js';

const total = { minutes: 0, rests: 0, circles: 0, far: 0, marks: 0, maybes: 0 };
for (const file of process.argv.slice(2)) {
  const { samples, words } = JSON.parse(await readFile(file, 'utf8'));
  const targets = new Map();
  const gestures = [];
  const finder = new RestFinder(rest => gestures.push(rest), () => true);
  for (const [time, x, y, name] of samples) {
    if (!targets.has(name)) targets.set(name, { key: name, path: name, page: '/' });
    finder.move(time, x, y, targets.get(name));
  }
  finder.leave(samples.at(-1)[0]);
  const { tokens, maybe } = placeMarks(words.map(([text, start, end]) => ({ text, start, end })), gestures);
  const rests = gestures.filter(({ kind }) => kind === 'rest');
  total.minutes += (samples.at(-1)[0] - samples[0][0]) / 60_000;
  total.rests += rests.filter(({ start, end }) => end - start > 200).length;
  total.far += rests.filter(({ start, end, travel }) => end - start >= TUNING.shortestRest && travel >= TUNING.shortestWay).length;
  total.circles += gestures.length - rests.length;
  total.marks += tokens.filter(token => 'mark' in token).length;
  total.maybes += maybe.length;
}
const { minutes, ...counts } = total;
console.log(`${minutes.toFixed(1)} minutes. A minute has:`);
const NAMES = { rests: 'rests over 0.2 s', circles: 'circles', far: 'long rests after a long way', marks: 'numbered marks', maybes: 'maybes' };
for (const [key, count] of Object.entries(counts)) console.log(`  ${(count / minutes).toFixed(2)} ${NAMES[key]}`);
