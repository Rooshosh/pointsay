import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeMarks, RestFinder, toMarkdown } from '../../.test-build/internals.mjs';

/** Words 300 ms apart; Whisper's own lateness is added, as in life. */
const say = (text, begin = 0) => text.split(' ').map((word, i) => ({ text: word, start: begin + i * 300 + 150, end: begin + i * 300 + 400 }));
const target = (name, more = {}) => ({ key: name, tag: name, name, path: name, page: '/', box: { x: 0, y: 0, width: 10, height: 10 }, ...more });
const click = (name, start) => ({ kind: 'click', start, end: start, target: target(name) });
/** Long, and after a long way. */
const rest = (name, start, end = start + 1200, travel = 600) => ({ kind: 'rest', start, end, target: target(name), travel });
const read = ({ tokens }) => tokens.map(token => token.word ?? `[${token.mark}]`).join(' ');

test('a mark goes before the word at which was clicked', () => {
  assert.equal(read(placeMarks(say('please make this button bigger'), [click('button', 700)])), 'please make [1] this button bigger');
});

test('the same element keeps its number, another gets the next', () => {
  const gestures = [click('a', 100), click('b', 1300), click('a', 2500)];
  assert.equal(read(placeMarks(say('one two three four five six seven eight nine ten'), gestures)), '[1] one two three four [2] five six seven eight [1] nine ten');
});

test('a rest alone is no mark, but the reader is told', () => {
  const { marks, maybe } = placeMarks(say('make this button a lot bigger please'), [rest('a', 200)]);
  assert.equal(marks.length, 0);
  assert.deepEqual(maybe.map(({ said, target }) => [said, target.name]), [['make this button a', 'a']]);
});

test('a rest at the word that this person says at every click is a mark', () => {
  const words = say('make this a bit larger and then this over there and here in the middle this must go');
  const { tokens, maybe } = placeMarks(words, [click('a', 400), click('b', 2200), rest('c', 4300)]);
  assert.equal(read({ tokens }), 'make [1] this a bit larger and then [2] this over there and here in the middle [3] this must go');
  assert.equal(maybe.length, 0);
});

test('short rests, those after a short way, in silence or on the way to a click are not even a maybe', () => {
  const words = say('one two three four five six seven eight nine ten');
  const idle = [rest('a', 300, 800), rest('b', 1500, 2900, 40), rest('c', 6000, 9000)];
  assert.equal(placeMarks(words, idle).maybe.length, 0);
  assert.equal(placeMarks(words, [rest('a', 300, 1200), click('b', 700), rest('b', 1300)]).maybe.length, 0);
});

test('a talk of a minute with a hand that is never still gives only a few maybes', () => {
  const words = say(Array.from({ length: 200 }, (_, i) => `word${i}`).join(' '));
  const { marks, maybe } = placeMarks(words, Array.from({ length: 30 }, (_, i) => rest(`thing${i}`, i * 2000)));
  assert.equal(marks.length, 0);
  assert.ok(maybe.length <= 7);
});

test('two things never share a word', () => {
  assert.equal(read(placeMarks(say('swap this and this please'), [click('a', 440), click('b', 600)])), 'swap [1] this [2] and this please');
});

test('the word that comes back at every mark draws the marks to it, in any language', () => {
  const words = say('gjør denne litt større og flytt denne helt ned og fjern denne nå');
  // A word too early each time.
  const { tokens } = placeMarks(words, [click('a', 100), click('b', 1600), click('c', 3100)]);
  assert.equal(read({ tokens }), 'gjør [1] denne litt større og flytt [2] denne helt ned og fjern [3] denne nå');
});

test('a selection takes the place of the click that began it', () => {
  const words = say('this part should go');
  const gestures = [click('p', 50), { kind: 'selection', start: 50, end: 700, target: target('p', { key: 'p "way too heavy"', selected: 'way too heavy' }) }];
  const { marks } = placeMarks(words, gestures);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].target.selected, 'way too heavy');
});

test('what is clicked after the last word, or without any, stands at the end', () => {
  assert.equal(read(placeMarks(say('and that'), [click('a', 3000)])), 'and that [1]');
  assert.equal(read(placeMarks([], [click('a', 3000)])), '[1]');
});

function play(samples) {
  const rests = [];
  const finder = new RestFinder(({ target, start, end }) => rests.push([target, start, end]));
  for (const [time, x, target = 'a'] of samples) finder.move(time, x, 0, target);
  finder.leave(samples.at(-1)[0]);
  return rests;
}

test('a sweep across the page is no rest', () => {
  const samples = Array.from({ length: 60 }, (_, i) => [i * 16, i * 20, `thing ${Math.floor(i / 6)}`]);
  assert.deepEqual(play(samples), []);
});

test('a trembling hand rests all the same', () => {
  const samples = Array.from({ length: 60 }, (_, i) => [i * 16, 100 + (i % 3)]);
  assert.deepEqual(play(samples), [['a', 0, 944]]);
});

test('going over a thing again and again is no rest', () => {
  assert.deepEqual(play(Array.from({ length: 120 }, (_, i) => [i * 16, 100 + 60 * Math.sin(i / 6)])).filter(([, start, end]) => end - start > 700), []);
});

test('the text for the agent', () => {
  const review = {
    id: '1',
    url: 'http://localhost:3000/',
    viewport: { width: 1440, height: 900 },
    seconds: 26.7,
    language: 'en',
    tokens: [{ word: 'make' }, { mark: 1 }, { word: 'this' }, { word: 'bigger' }, { mark: 2 }],
    marks: [
      { number: 1, target: target('button.order', { text: 'Order "now"', path: 'main > button.order', box: { x: 312, y: 540, width: 148, height: 36 }, style: 'font 14px/20px 500', source: { file: 'src/Hero.tsx', line: 42, component: 'Hero' } }) },
      { number: 2, target: target('h1', { page: '/about' }) },
    ],
    maybe: [{ said: 'this one is', target: target('p', { text: 'A long text about nothing in particular' }) }],
  };
  assert.equal(
    toMarkdown(review),
    `# Spoken review of http://localhost:3000/ (1440 × 900), 27 s
The words come from speech recognition: one that makes no sense may stand for one that sounds like it.
A file named below can be a shared component. Then change only the one that is meant.

make [1] this bigger [2]

[1] button.order "Order 'now'"
    src/Hero.tsx:42 (Hero)
    main > button.order   at 312,540, 148 × 36   font 14px/20px 500

[2] h1
    h1   at 0,0, 10 × 10
    on /about

Not clicked, the pointer only rested here, which often means nothing: at "this one is" p "A long text about nothing in…" p
`,
  );
});

test('clicking back and forth after the last word leaves each thing there once', () => {
  const gestures = [click('a', 100), click('b', 4000), click('a', 6000), click('b', 8000), click('a', 10000)];
  assert.equal(read(placeMarks(say('one two three'), gestures)), '[1] one two three [2] [1]');
});
