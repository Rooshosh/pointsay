/**
 * How long somebody waits after a review of a minute, and how much of it gets lost: several reviews in one go.
 *   node test/quality/long.mjs SOUNDS
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Recording, Speech } from '../../dist/index.js';
import { readWav } from '../tools/wav.mjs';
import { countErrors } from './score.mjs';

const { reviews } = JSON.parse(await readFile(new URL('reviews.json', import.meta.url), 'utf8')).tuning;
const speech = new Speech(process.env.POINTSAY_MODEL ?? 'base');
await speech.start();

const chosen = [];
let seconds = 0;
for (const review of reviews.filter(({ language }) => language === 'en')) {
  if (seconds > 55) break;
  chosen.push(review);
  seconds += review.seconds;
}
const recording = new Recording('long', { url: 'http://localhost/', viewport: { width: 1, height: 1 }, languages: ['en'] }, speech);
const began = performance.now();
let sent = 0;
let number = 0;
for (const { id } of chosen) {
  const { rate, samples } = await readWav(join(process.argv[2], `${id}.wav`));
  for (let at = 0; at < samples.length; at += rate / 4) {
    // As fast as somebody talks, since what counts is how much is left to do at the end.
    await new Promise(resolve => setTimeout(resolve, began + (sent += 250) - performance.now()));
    const piece = samples.slice(at, at + rate / 4);
    recording.addSound('take', rate, 0, number, piece);
    number += piece.length;
  }
}
const stopped = performance.now();
const words = await recording.words();
const said = chosen.flatMap(review => review.words);
console.log(`${seconds.toFixed(0)} s of speech, words ${Math.round(performance.now() - stopped)} ms after stop, ${countErrors(said, words.map(word => word.text))} of ${said.length} words wrong`);
process.exit();
