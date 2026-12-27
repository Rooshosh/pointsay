import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { dropInvented, findInTemplate, findUnheard, readStack, Recording, Resampler, Reviews, Segmenter, SourceMap } from '../../.test-build/internals.mjs';

const tone = (seconds, rate, pitch = 440, level = 0.3) => Float32Array.from({ length: seconds * rate }, (_, i) => level * Math.sin((2 * Math.PI * pitch * i) / rate));
const loudness = sound => Math.sqrt(sound.reduce((sum, sample) => sum + sample * sample, 0) / sound.length);

test('resampling in pieces keeps length and pitch, and folds nothing back', () => {
  for (const rate of [44_100, 48_000, 16_000]) {
    const resampler = new Resampler(rate);
    const input = tone(1, rate);
    const output = [];
    for (let at = 0; at < input.length; at += 1111) output.push(...resampler.push(input.slice(at, at + 1111)));
    assert.ok(Math.abs(output.length - 16_000) < 30, `${rate}: ${output.length}`);
    let crossings = 0;
    for (let i = 1; i < output.length; i++) if (output[i - 1] < 0 && output[i] >= 0) crossings++;
    assert.ok(Math.abs(crossings - 440) < 3, `${rate}: ${crossings}`);
  }
  assert.ok(loudness(new Resampler(48_000).push(tone(1, 48_000, 12_000))) < 0.01);
});

test('sound is cut in a pause, and silence is left out', () => {
  const segmenter = new Segmenter();
  const silence = new Float32Array(16_000);
  const parts = [silence, tone(9, 16_000), silence, tone(3, 16_000), silence, silence].flatMap(part => segmenter.push(part));
  assert.equal(parts.length, 1);
  assert.ok(Math.abs(parts[0].start - 0.7) < 0.1);
  const [last] = segmenter.finish();
  assert.ok(Math.abs(last.start - 10.7) < 0.1, String(last.start));
  assert.ok(Math.abs(last.sound.length / 16_000 - 3.6) < 0.15);
  assert.deepEqual(new Segmenter().finish(), []);
});

test('somebody who never pauses is cut all the same, before Whisper runs full', () => {
  const segmenter = new Segmenter();
  const parts = Array.from({ length: 70 }, () => segmenter.push(tone(1, 16_000))).flat();
  assert.ok(parts.length >= 2);
  for (const { sound } of parts) assert.ok(sound.length <= 30 * 16_000);
});

test('words made up in silence, and one word over and over, are dropped', () => {
  const word = (text, start) => ({ text, start, end: start + 0.2 });
  const speech = Array.from({ length: 200 }, (_, i) => i < 100);
  assert.deepEqual(dropInvented([word('yes', 0.5), word('Thanks', 3.5)], speech).map(({ text }) => text), ['yes']);
  assert.equal(dropInvented(Array.from({ length: 9 }, (_, i) => word('no', i * 0.2)), speech).length, 4);
});

test('sound that arrives out of order or not at all keeps every word at its time', async () => {
  const RATE = 16_000;
  // Stands in for Whisper: one word where the loud part of the sound begins.
  const speech = {
    language: async () => 'en',
    words: async sound => {
      const start = sound.findIndex(sample => Math.abs(sample) > 0.1) / RATE;
      return [{ text: 'word', start, end: start + 0.5 }];
    },
  };
  const sound = new Int16Array(RATE * 5);
  sound.set(tone(0.8, RATE).map(sample => sample * 32767), RATE * 4);
  const piece = RATE / 4;
  const pieces = Array.from({ length: 20 }, (_, i) => [i * piece, sound.slice(i * piece, (i + 1) * piece)]);
  const hear = async order => {
    const recording = new Recording('1', { url: 'http://localhost/', viewport: {}, languages: ['en'] }, speech);
    for (const [from, samples] of order) recording.addSound('a', RATE, 1000, from, samples);
    return (await recording.words()).map(({ start }) => Math.round(start / 20) * 20);
  };
  assert.deepEqual(await hear(pieces), [5000]);
  assert.deepEqual(await hear([pieces[1], pieces[0], ...pieces.slice(3), pieces[2]]), [5000]);
  assert.deepEqual(await hear([...pieces.slice(0, 5), ...pieces.slice(7)]), [5000]);
});

test('speech without words is found again', () => {
  const speech = Array.from({ length: 300 }, (_, i) => i < 280);
  const words = [{ start: 0.1, end: 0.5 }, { start: 0.6, end: 2 }];
  assert.deepEqual(findUnheard(words, speech), [{ from: 100, to: 300 }]);
  assert.deepEqual(findUnheard([...words, { start: 2.5, end: 5.5 }], speech), []);
});

test('stacks of all three browsers', () => {
  const place = [{ url: 'http://localhost:4747/src/App.tsx?t=1', line: 23, column: 20 }];
  assert.deepEqual(readStack('Error: react-stack-top-frame\n    at App (http://localhost:4747/src/App.tsx?t=1:23:20)'), place);
  assert.deepEqual(readStack('App@http://localhost:4747/src/App.tsx?t=1:23:20\n'), place);
  assert.deepEqual(readStack('    at async Page (about://React/Server/webpack-internal:///(rsc)/./app/page.tsx?5:25:88)')[0], {
    url: 'about://React/Server/webpack-internal:///(rsc)/./app/page.tsx?5',
    line: 25,
    column: 88,
  });
  assert.deepEqual(readStack('    at Object.react_stack_bottom_frame (http://a/b.js:1:1)\n    at x (http://a/c.js:1:1)'), []);
});

test('source maps, also in sections', () => {
  // Generated 1:1 is a.ts 1:1, 2:5 is a.ts 3:3.
  const map = { sources: ['a.ts'], mappings: 'AAAA;IAEE' };
  const from = new URL('http://localhost/src/a.js');
  assert.deepEqual(new SourceMap(map, from).find(2, 9), { file: 'http://localhost/src/a.ts', line: 3 });
  const sections = { sections: [{ offset: { line: 0, column: 0 }, map: { sources: ['b.ts'], mappings: 'AAAA' } }, { offset: { line: 10, column: 0 }, map }] };
  assert.deepEqual(new SourceMap(sections, from).find(12, 9), { file: 'http://localhost/src/a.ts', line: 3 });
  assert.equal(new SourceMap(map, from).find(3, 1), undefined);
});

test('a line in a Vue template only when there is no doubt', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pointsay-'));
  const file = join(folder, 'A.vue');
  await writeFile(file, '<script>"<h1>"</script>\n<template>\n  <h1>a</h1>\n  <p class="x">b</p>\n  <p class="y">c</p>\n  <b/><b/>\n</template>\n');
  assert.equal(await findInTemplate(file, { tag: 'h1' }), 3);
  assert.equal(await findInTemplate(file, { tag: 'p', classes: ['y', 'open'] }), 5);
  assert.equal(await findInTemplate(file, { tag: 'p', classes: ['x', 'y'] }), undefined);
  assert.equal(await findInTemplate(file, { tag: 'b' }), undefined);
  await rm(folder, { recursive: true });
});

test('an agent gets a review once, and not before the person is done with it', async () => {
  const reviews = new Reviews();
  const never = new AbortController().signal;
  const review = id => ({ id, tokens: [], marks: [] });
  reviews.add(review('a'));
  assert.equal(await reviews.next(10, never), undefined);
  reviews.send('a');
  assert.equal((await reviews.next(10, never)).id, 'a');
  assert.equal(await reviews.next(10, never), undefined);

  const waiting = reviews.next(1000, never);
  assert.equal(reviews.agentsWaiting, 1);
  reviews.add(review('b'));
  reviews.send('b');
  assert.equal((await waiting).id, 'b');
  assert.equal(reviews.agentsWaiting, 0);

  reviews.add(review('c'));
  reviews.copied('c'); // pasted by hand
  assert.equal(await reviews.next(10, never), undefined);
  assert.equal(reviews.last().id, 'c');
});
