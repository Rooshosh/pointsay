/**
 * Puts the marks between the words. No word lists: "this" is another word in every language, so only time counts.
 *
 * The numbers here were tuned on the part of the quality set in test/quality that is meant for it.
 */
import type { Gesture, Mark, Target, Token, Word } from './types.js';

export interface Tuning {
  /** Whisper puts words this many milliseconds late. */
  wordsLate: number;
  /** How long the pointer must rest while somebody talks. */
  shortestRest: number;
  /** Silence shorter than this is still part of talking. */
  breath: number;
  /** Two gestures on one element within this time are one. */
  sameGesture: number;
  /** People settle on a thing this long before they say its word. */
  settleFirst: number;
  /** How far from that moment the word may be. */
  reach: number;
  /** How far the moments of pointing and of saying the word usually lie apart. */
  spread: number;
  /** What it is worth when this person says a word at every mark, against that distance squared. */
  habit: number;
}

export const TUNING: Tuning = {
  wordsLate: 150,
  shortestRest: 200,
  breath: 700,
  sameGesture: 1500,
  settleFirst: 100,
  reach: 550,
  spread: 250,
  habit: 4,
};

interface Span {
  start: number;
  end: number;
}

export function placeMarks(heard: Word[], gestures: Gesture[], tuning: Tuning = TUNING): { tokens: Token[]; marks: Mark[] } {
  const words = heard.map(word => ({ ...word, start: word.start - tuning.wordsLate, end: word.end - tuning.wordsLate }));
  const talking = joinSpans(words, tuning.breath);
  const pointed: { time: number; gesture: Gesture }[] = [];

  for (const gesture of joinGestures(gestures, tuning.sameGesture)) {
    let time = gesture.start;
    if (gesture.kind === 'rest') {
      const spoken = talking.find(span => overlap(span, gesture) >= tuning.shortestRest);
      if (!spoken) continue;
      time = Math.max(time, spoken.start);
    }
    pointed.push({ time: time + tuning.settleFirst, gesture });
  }

  const habits = findHabits(words, pointed.map(({ time }) => time), tuning.reach);
  const costs = pointed.map(({ time }) => words.map((word, i) => ((word.start - time) / tuning.spread) ** 2 - tuning.habit * habits(i)));
  const places = cheapestOrder(costs, pointed.map(({ time }) => time > (words.at(-1)?.end ?? 0)));
  const placed = pointed.map(({ gesture }, i) => ({ word: places[i], gesture }));
  return number(words, placed);
}

/**
 * Whatever this person says while pointing, "this", "denne" or "over here", comes back at one mark after the other. A
 * word that is near several marks and hardly anywhere else is likely to be the one, in any language.
 *
 * @returns for the word at an index, from 0 (never at another mark) to 1 (at every mark and only there)
 */
function findHabits(words: Word[], times: number[], reach: number): (index: number) => number {
  const plain = words.map(word => word.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const total = new Map<string, number>();
  for (const word of plain) total.set(word, (total.get(word) ?? 0) + 1);
  const near = times.map(time => new Set(plain.filter((_, i) => Math.abs(words[i].start - time) <= reach)));
  return index => {
    const word = plain[index];
    const marks = near.filter(set => set.has(word)).length;
    if (marks < 2) return 0;
    return ((marks - 1) / (times.length - 1)) * Math.min(1, marks / total.get(word)!);
  };
}

/**
 * Gives each mark a word of its own, in the order in which things were pointed at, so that the whole fits best.
 *
 * @param costs for each mark, how badly each word fits
 * @param afterAll for each mark, whether everything was said by then; it goes behind the last word
 * @returns for each mark the index of its word
 */
function cheapestOrder(costs: number[][], afterAll: boolean[]): number[] {
  const count = costs[0]?.length ?? 0;
  const placed = afterAll.filter(after => !after).length;
  // best[m][w]: the lowest cost of the first m marks within the first w words.
  const best = [new Array<number>(count + 1).fill(0)];
  for (let m = 1; m <= placed; m++) {
    best.push(new Array<number>(count + 1).fill(Infinity));
    for (let w = 1; w <= count; w++) best[m][w] = Math.min(best[m][w - 1], best[m - 1][w - 1] + costs[m - 1][w - 1]);
  }
  const places = new Array<number>(costs.length).fill(count);
  // More marks than words: what does not fit stays behind the last word.
  let m = placed;
  while (m > 0 && best[m][count] === Infinity) m--;
  for (let w = count; m > 0; w--) if (best[m][w] !== best[m][w - 1]) places[--m] = w - 1;
  return places;
}

function number(words: Word[], placed: { word: number; gesture: Gesture }[]): { tokens: Token[]; marks: Mark[] } {
  const marks: Mark[] = [];
  const tokens: Token[] = [];
  let next = 0;
  let before: Mark | undefined;
  for (let i = 0; i <= words.length; i++) {
    for (; placed[next]?.word === i; next++) {
      const { target } = placed[next].gesture;
      let mark = marks.find(known => known.target.key === target.key);
      if (!mark) marks.push((mark = { number: marks.length + 1, target }));
      if (mark !== before) tokens.push({ mark: mark.number });
      before = mark;
    }
    if (words[i]) tokens.push({ word: words[i].text });
  }
  return { tokens, marks };
}

/** Rests, clicks and selections on one element shortly after each other are one gesture. */
function joinGestures(gestures: Gesture[], gap: number): Gesture[] {
  const joined: Gesture[] = [];
  for (const gesture of [...gestures].sort((a, b) => a.start - b.start)) {
    const last = joined.at(-1);
    if (last && isSame(last.target, gesture.target) && gesture.start - last.end < gap) {
      last.end = Math.max(last.end, gesture.end);
      if (gesture.kind !== 'rest') last.kind = gesture.kind;
      if (gesture.target.selected) last.target = gesture.target;
    } else {
      joined.push({ ...gesture });
    }
  }
  return joined;
}

/** Text selected in an element is something of its own, but the click that began it is not. */
function isSame(a: Target, b: Target): boolean {
  return a.key === b.key || (a.page === b.page && a.path === b.path && !(a.selected && b.selected));
}

function joinSpans(spans: Span[], gap: number): Span[] {
  const joined: Span[] = [];
  for (const { start, end } of spans) {
    const last = joined.at(-1);
    if (last && start - last.end < gap) last.end = Math.max(last.end, end);
    else joined.push({ start, end });
  }
  return joined;
}

const overlap = (a: Span, b: Span) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
