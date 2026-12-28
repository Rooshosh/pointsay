/**
 * Puts the marks between the words. No word lists: "this" is another word in every language, so only time counts.
 *
 * What is done on purpose (a click or a selection) always becomes a mark. A pointer that only rests hardly ever
 * means anything: people who talk about a page rest it somewhere every other second. So a rest needs good evidence.
 *
 * The numbers here were tuned on the part of the quality set in test/quality that is meant for it.
 */
import type { Gesture, Mark, Maybe, Target, Token, Word } from './types.js';

export interface Tuning {
  /** Whisper puts words this many milliseconds late. */
  wordsLate: number;
  /** Silence shorter than this is still part of talking. */
  breath: number;
  /** Two gestures on one element within this time are one. */
  sameGesture: number;
  /** People settle on a thing this long before they say its word. */
  settleFirst: number;
  /** The same for a click, which comes a moment after settling. */
  clickFirst: number;
  /** How far from that moment the word may be. */
  reach: number;
  /** How far the moments of pointing and of saying the word usually lie apart. */
  spread: number;
  /** What it is worth when this person says a word at every mark, against that distance squared. */
  habit: number;
  /** A rest shorter than this, or after a shorter way in pixels, means nothing. */
  shortestRest: number;
  shortestWay: number;
  /** How much of a habit the word at a rest must be, from 0 to 1, to make it a mark. */
  restHabit: number;
  /** A rest this close to something done on purpose is only part of the way there. */
  apart: number;
  /** Of the other rests, at most one in so many milliseconds is passed on as a maybe. */
  maybeEvery: number;
}

export const TUNING: Tuning = {
  wordsLate: 150,
  breath: 700,
  sameGesture: 1500,
  settleFirst: 100,
  clickFirst: -100,
  reach: 550,
  spread: 250,
  habit: 4,
  shortestRest: 700,
  shortestWay: 300,
  restHabit: 0.3,
  apart: 700,
  maybeEvery: 10_000,
};

interface Span {
  start: number;
  end: number;
}

interface Pointed {
  /** When the word is expected. */
  time: number;
  gesture: Gesture;
}

export interface Placed {
  tokens: Token[];
  marks: Mark[];
  /** Rests that may mean something, for a reader who can judge that from the words. */
  maybe: Maybe[];
}

export function placeMarks(heard: Word[], gestures: Gesture[], tuning: Tuning = TUNING): Placed {
  const words = heard.map(word => ({ ...word, start: word.start - tuning.wordsLate, end: word.end - tuning.wordsLate }));
  const done = joinGestures(gestures.filter(({ kind }) => kind !== 'rest'), tuning.sameGesture);
  const sure = done.map(gesture => ({ time: gesture.start + (gesture.kind === 'click' ? tuning.clickFirst : tuning.settleFirst), gesture }));
  const rests = findRests(words, gestures, done, tuning);

  const habitsOfSure = findHabits(words, sure, tuning.reach);
  const isLikely = ({ time }: Pointed) => words.some((word, i) => Math.abs(word.start - time) <= tuning.reach && habitsOfSure(i) >= tuning.restHabit);
  const likely = rests.filter(isLikely);

  const pointed = [...sure, ...likely].sort((a, b) => a.time - b.time);
  const habits = findHabits(words, pointed, tuning.reach);
  const costs = pointed.map(({ time }) => words.map((word, i) => ((word.start - time) / tuning.spread) ** 2 - tuning.habit * habits(i)));
  const places = cheapestOrder(costs, pointed.map(({ time }) => time > (words.at(-1)?.end ?? 0)));
  const placed = pointed.map(({ gesture }, i) => ({ word: places[i], gesture }));
  return { ...number(words, placed), maybe: findMaybes(words, rests.filter(rest => !likely.includes(rest)), tuning) };
}

/** @returns the rests that could mean something at all: long, after some way, while talking, and not beside a sure mark */
function findRests(words: Word[], gestures: Gesture[], done: Gesture[], tuning: Tuning): Pointed[] {
  const talking = joinSpans(words, tuning.breath);
  const found: Pointed[] = [];
  for (const gesture of gestures) {
    if (gesture.kind !== 'rest' || (gesture.travel ?? 0) < tuning.shortestWay) continue;
    const spoken = talking.find(span => overlap(span, gesture) >= tuning.shortestRest);
    if (!spoken) continue;
    const start = Math.max(gesture.start, spoken.start);
    const isPart = done.some(sure =>
      isSame(sure.target, gesture.target)
        ? overlap(sure, gesture) > -tuning.sameGesture
        : overlap(sure, { start, end: start }) > -tuning.apart,
    );
    if (!isPart) found.push({ time: start + tuning.settleFirst, gesture });
  }
  return found.sort((a, b) => a.time - b.time);
}

/** So many maybes cost nothing, however short the talk. */
const FEW = 3;

/** The longest ways lead to where somebody wanted to go. */
function findMaybes(words: Word[], rests: Pointed[], tuning: Tuning): Maybe[] {
  if (!words.length) return [];
  const most = Math.max(FEW, Math.ceil((words.at(-1)!.end - words[0].start) / tuning.maybeEvery));
  const best = [...rests].sort((a, b) => (b.gesture.travel ?? 0) - (a.gesture.travel ?? 0)).slice(0, most);
  return rests
    .filter(rest => best.includes(rest))
    .map(({ time, gesture }) => {
      const nearest = words.reduce((best, word, i) => (Math.abs(word.start - time) < Math.abs(words[best].start - time) ? i : best), 0);
      const said = words.slice(Math.max(0, nearest - 1), nearest + 3).map(word => word.text);
      return { said: said.join(' '), target: gesture.target };
    });
}

/**
 * Whatever this person says while pointing, "this", "denne" or "over here", comes back at one mark after the other. A
 * word that is near several marks and hardly anywhere else is likely to be the one, in any language.
 *
 * @returns for the word at an index, from 0 (never at another mark) to 1 (at every mark and only there)
 */
function findHabits(words: Word[], pointed: Pointed[], reach: number): (index: number) => number {
  const plain = words.map(word => word.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const total = new Map<string, number>();
  for (const word of plain) total.set(word, (total.get(word) ?? 0) + 1);
  const near = pointed.map(({ time }) => new Set(plain.filter((_, i) => Math.abs(words[i].start - time) <= reach)));
  return index => {
    const word = plain[index];
    const marks = near.filter(set => set.has(word)).length;
    if (marks < 2) return 0;
    return ((marks - 1) / (pointed.length - 1)) * Math.min(1, marks / total.get(word)!);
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
  /** Clicked after the last word, back and forth perhaps. There is nothing to put them at, so each stands there once. */
  const inSilence = new Set<Mark>();
  for (let i = 0; i <= words.length; i++) {
    for (; placed[next]?.word === i; next++) {
      const { target } = placed[next].gesture;
      let mark = marks.find(known => known.target.key === target.key);
      if (!mark) marks.push((mark = { number: marks.length + 1, target }));
      if (mark !== before && !inSilence.has(mark)) tokens.push({ mark: mark.number });
      if (i === words.length) inSilence.add(mark);
      before = mark;
    }
    if (words[i]) tokens.push({ word: words[i].text });
  }
  return { tokens, marks };
}

/** Clicks and selections on one element shortly after each other are one gesture. */
function joinGestures(gestures: Gesture[], gap: number): Gesture[] {
  const joined: Gesture[] = [];
  for (const gesture of [...gestures].sort((a, b) => a.start - b.start)) {
    const last = joined.at(-1);
    if (last && isSame(last.target, gesture.target) && gesture.start - last.end < gap) {
      last.end = Math.max(last.end, gesture.end);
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
