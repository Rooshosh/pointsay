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
}

export const TUNING: Tuning = {
  wordsLate: 150,
  shortestRest: 250,
  breath: 700,
  sameGesture: 1500,
  settleFirst: 0,
};

interface Span {
  start: number;
  end: number;
}

export function placeMarks(heard: Word[], gestures: Gesture[], tuning: Tuning = TUNING): { tokens: Token[]; marks: Mark[] } {
  const words = heard.map(word => ({ ...word, start: word.start - tuning.wordsLate, end: word.end - tuning.wordsLate }));
  const talking = joinSpans(words, tuning.breath);
  const placed: { word: number; gesture: Gesture }[] = [];

  for (const gesture of joinGestures(gestures, tuning.sameGesture)) {
    let time = gesture.start;
    if (gesture.kind === 'rest') {
      const spoken = talking.find(span => overlap(span, gesture) >= tuning.shortestRest);
      if (!spoken) continue;
      time = Math.max(time, spoken.start);
    }
    let word = nearest(words, time + tuning.settleFirst);
    const before = placed.at(-1);
    // Two things cannot both be the same "this", and marks stay in the order in which they were pointed at.
    if (before && word <= before.word) word = Math.min(before.word + 1, words.length);
    placed.push({ word, gesture });
  }
  return number(words, placed);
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

/** @returns the index of the word that starts nearest to a moment, or the end of the text if all is said by then */
function nearest(words: Word[], time: number): number {
  const last = words.at(-1);
  if (!last || time > last.end) return words.length;
  let best = 0;
  words.forEach((word, i) => {
    if (Math.abs(word.start - time) < Math.abs(words[best].start - time)) best = i;
  });
  return best;
}
