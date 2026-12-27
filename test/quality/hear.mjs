/**
 * Lets pointsay's own speech part hear the quality set, and keeps the words, so that placing marks can be measured in
 * seconds afterwards.   node test/quality/hear.mjs SOUNDS [tuning|held-out] [--dry]
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Recording, Speech } from '../../dist/index.js';
import { readWav } from '../tools/wav.mjs';
import { countErrors } from './score.mjs';

const [folder, only] = process.argv.slice(2).filter(text => !text.startsWith('--'));
const sets = JSON.parse(await readFile(new URL('reviews.json', import.meta.url), 'utf8'));
const AT_ONCE = Number(process.env.AT_ONCE ?? 3);
const lanes = Array.from({ length: AT_ONCE }, () => new Speech(process.env.POINTSAY_MODEL ?? 'base'));
await lanes[0].start(); // fetches the model, once
await Promise.all(lanes.map(speech => speech.start()));

for (const part of only ? [only] : Object.keys(sets)) {
  const heard = {};
  let errors = 0;
  let spoken = 0;
  let working = 0;
  let seconds = 0;
  const queue = [...sets[part].reviews];
  const listen = async speech => {
    for (let review = queue.shift(); review; review = queue.shift()) {
      const { id, language, words: said } = review;
      const { rate, samples } = await readWav(join(folder, `${id}.wav`));
      // A browser asks for the person's own language and usually English.
      const start = { url: 'http://localhost/', viewport: { width: 1440, height: 900 }, languages: [...new Set([language, 'en'])] };
      const recording = new Recording(id, start, speech);
      const began = performance.now();
      for (let at = 0; at < samples.length; at += rate / 4) recording.addSound('take', rate, 0, at, samples.slice(at, at + rate / 4));
      const words = await recording.words();
      heard[id] = words.map(({ text, start, end }) => [text, Math.round(start), Math.round(end)]);
      const wrong = countErrors(said, words.map(word => word.text));
      errors += wrong;
      spoken += said.length;
      working += performance.now() - began;
      seconds += review.seconds;
      console.log(id, `${wrong} wrong`, words.map(word => word.text).join(' ').slice(0, 150));
    }
  };
  await Promise.all(lanes.map(listen));
  console.log(`${part}: ${errors} of ${spoken} words wrong (${((100 * errors) / spoken).toFixed(1)} %)`);
  console.log(`${(working / 1000 / seconds).toFixed(2)} s of work for 1 s of speech, ${AT_ONCE} at once`);
  if (process.argv.includes('--dry')) continue;
  const lines = sets[part].reviews.map(({ id }) => `  ${JSON.stringify(id)}: ${JSON.stringify(heard[id])}`);
  await writeFile(new URL(`heard-${part}.json`, import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
}
process.exit();
