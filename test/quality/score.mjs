/** Compares the marks with the answers. */

const plain = word => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function distances(spoken, heard) {
  const a = spoken.map(plain);
  const b = heard.map(plain);
  const cost = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i + j));
  const replace = (i, j) => cost[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cost[i][j] = Math.min(replace(i, j), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  }
  return { cost, replace };
}

/** Words that are wrong, missing or too many. */
export const countErrors = (spoken, heard) => distances(spoken, heard).cost[spoken.length][heard.length];

/**
 * Finds each spoken word among the heard ones, since some are heard wrongly, split or left out.
 * @returns for each spoken word the index of the heard one
 */
export function align(spoken, heard) {
  const { cost, replace } = distances(spoken, heard);
  const found = [];
  for (let i = spoken.length, j = heard.length; i > 0; ) {
    if (j > 0 && cost[i][j] === replace(i, j)) found[--i] = --j;
    else if (j > 0 && cost[i][j] === cost[i][j - 1] + 1) j--;
    else found[--i] = j;
  }
  return found;
}

/** Wiggling over a thing or along it is no way of marking. Whoever does it means the thing, so a mark there is not wrong. */
const KINDS = { click: 'click', still: 'rest' };
const nothing = () => ({
  points: 0,
  element: 0,
  word: 0,
  near: 0,
  wrong: 0,
  minutes: 0,
  /** The same for people who never point. */
  idle: { wrong: 0, minutes: 0 },
  /** For each way to point: how often, and how often found. */
  kinds: { click: [0, 0], rest: [0, 0] },
  /** Rests that were not marked but passed on as a maybe, and all that were passed on. */
  maybe: { right: 0, all: 0 },
  misses: [],
});

/**
 * @param review from reviews.json
 * @param tokens words and marks as pointsay gives them
 * @param pathOf the path of the mark with this number
 * @param wanted the path of the element behind each selector
 * @param maybe the paths of what was passed on as a maybe
 */
export function score(review, tokens, pathOf, wanted, maybe = []) {
  const words = [];
  const marks = [];
  for (const token of tokens) {
    if ('word' in token) words.push(...token.word.split(' '));
    else marks.push({ at: words.length, path: pathOf(token.mark), used: false });
  }
  const places = align(review.words, words);
  const result = nothing();
  const left = [...maybe];
  for (const point of review.points) {
    const kind = result.kinds[KINDS[point.how]];
    const place = places[point.word];
    const near = marks.filter(mark => !mark.used && mark.path === wanted[point.selector] && Math.abs(mark.at - place) <= 4);
    const mark = near.sort((a, b) => Math.abs(a.at - place) - Math.abs(b.at - place))[0];
    if (!kind) {
      if (mark) mark.used = true;
      continue;
    }
    result.points++;
    kind[0]++;
    if (!mark) {
      result.misses.push(`${review.id} ${point.selector} (${point.how}, ${(point.settles - point.begins).toFixed(2)} s)`);
      const passed = left.indexOf(wanted[point.selector]);
      if (passed >= 0) result.maybe.right += left.splice(passed, 1).length;
      continue;
    }
    mark.used = true;
    kind[1]++;
    result.element++;
    if (mark.at === place) result.word++;
    if (Math.abs(mark.at - place) <= 1) result.near++;
  }
  result.wrong = marks.filter(mark => !mark.used).length;
  result.minutes = review.seconds / 60;
  result.maybe.all = maybe.length;
  if (!review.points.length) result.idle = { wrong: result.wrong, minutes: result.minutes };
  return result;
}

const sum = (a, b) => {
  if (Array.isArray(a)) return typeof a[0] === 'number' ? a.map((value, i) => value + b[i]) : [...a, ...b];
  if (typeof a === 'object') return Object.fromEntries(Object.keys(a).map(key => [key, sum(a[key], b[key])]));
  return a + b;
};

export const add = results => results.reduce(sum, nothing());

export function report({ points, element, word, near, wrong, minutes, idle, kinds, maybe }) {
  const share = (count, all) => (all ? `${((100 * count) / all).toFixed(1)} %` : 'none');
  const found = Object.entries(kinds).map(([kind, [all, found]]) => `${kind} ${share(found, all)} of ${all}`);
  return [
    `found: ${found.join(', ')}; together ${share(element, points)} of ${points}`,
    `of those found: at the exact word ${share(word, element)}, within one word ${share(near, element)}`,
    `wrong marks: ${(wrong / minutes).toFixed(2)} a minute, ${idle.minutes ? (idle.wrong / idle.minutes).toFixed(2) : '?'} when nobody points`,
    `maybes: ${(maybe.all / minutes).toFixed(1)} a minute, ${maybe.right} of ${maybe.all} right`,
  ].join('\n  ');
}
