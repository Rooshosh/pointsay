import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeMarks, RestFinder, toMarkdown } from '../../.test-build/internals.mjs';

/** Words 300 ms apart; Whisper's own lateness is added, as in life. */
const say = (text, begin = 0) => text.split(' ').map((word, i) => ({ text: word, start: begin + i * 300 + 150, end: begin + i * 300 + 400 }));
const target = (name, more = {}) => ({ key: name, tag: name, name, path: name, page: '/', box: { x: 0, y: 0, width: 10, height: 10 }, ...more });
const rest = (name, start, end = start + 500) => ({ kind: 'rest', start, end, target: target(name) });
const read = ({ tokens }) => tokens.map(token => token.word ?? `[${token.mark}]`).join(' ');

test('a mark goes before the word at which the pointer settled', () => {
  assert.equal(read(placeMarks(say('please make this button bigger'), [rest('button', 550)])), 'please make [1] this button bigger');
});

test('the same element keeps its number, another gets the next', () => {
  const gestures = [rest('a', 0), rest('b', 1200), rest('a', 2400)];
  assert.equal(read(placeMarks(say('one two three four five six seven eight nine ten'), gestures)), '[1] one two three four [2] five six seven eight [1] nine ten');
});

test('resting while nobody talks is not a mark, but a click is', () => {
  const words = say('hello there', 5000);
  assert.equal(placeMarks(words, [rest('a', 0, 3000)]).marks.length, 0);
  assert.equal(placeMarks(words, [{ ...rest('a', 5000, 5000), kind: 'click' }]).marks.length, 1);
});

test('a pointer that rested before the first word belongs to the first word', () => {
  assert.equal(read(placeMarks(say('this is wrong', 4000), [rest('a', 0, 5000)])), '[1] this is wrong');
});

test('a short stop on the way is not a mark', () => {
  assert.equal(placeMarks(say('one two three'), [rest('a', 300, 440)]).marks.length, 0);
});

test('two things never share a word', () => {
  assert.equal(read(placeMarks(say('swap this and this please'), [rest('a', 200, 440), rest('b', 450, 900)])), 'swap [1] this [2] and this please');
});

test('the word that comes back at every mark draws the marks to it, in any language', () => {
  const words = say('gjør denne litt større og flytt denne helt ned og fjern denne nå');
  // Settled a word too early each time.
  const { tokens } = placeMarks(words, [rest('a', 0), rest('b', 1500), rest('c', 3000)]);
  assert.equal(read({ tokens }), 'gjør [1] denne litt større og flytt [2] denne helt ned og fjern [3] denne nå');
});

test('a selection takes the place of the click that began it', () => {
  const words = say('this part should go');
  const gestures = [
    { ...rest('p', 50, 50), kind: 'click' },
    { kind: 'selection', start: 50, end: 700, target: target('p', { key: 'p "way too heavy"', selected: 'way too heavy' }) },
  ];
  const { marks } = placeMarks(words, gestures);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].target.selected, 'way too heavy');
});

test('what is pointed at after the last word stands at the end', () => {
  assert.equal(read(placeMarks(say('and that'), [{ ...rest('a', 3000, 3000), kind: 'click' }])), 'and that [1]');
  assert.equal(read(placeMarks([], [{ ...rest('a', 3000, 3000), kind: 'click' }])), '[1]');
});

function play(samples, small = () => true) {
  const rests = [];
  const finder = new RestFinder(({ target, start, end }) => rests.push([target, start, end]), small);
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
  assert.deepEqual(play(samples)[0], ['a', 0, 944]);
});

test('drawing circles on a small thing points at it, on a large one it does not', () => {
  const circles = Array.from({ length: 80 }, (_, i) => [i * 16, 100 + 60 * Math.sin(i / 4)]);
  assert.equal(play(circles).filter(([, start, end]) => end - start > 550).length, 1);
  assert.equal(play(circles, () => false).filter(([, start, end]) => end - start > 550).length, 0);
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
  };
  assert.equal(
    toMarkdown(review),
    `# Spoken review of http://localhost:3000/ (1440 × 900), 27 s

make [1] this bigger [2]

[1] button.order "Order 'now'"
    src/Hero.tsx:42 (Hero)
    main > button.order   at 312,540, 148 × 36   font 14px/20px 500

[2] h1
    h1   at 0,0, 10 × 10
    on /about
`,
  );
});
