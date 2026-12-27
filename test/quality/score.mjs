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

/**
 * @param review from reviews.json
 * @param tokens words and marks as pointsay gives them
 * @param pathOf the path of the mark with this number
 * @param wanted the path of the element behind each selector
 */
export function score(review, tokens, pathOf, wanted) {
  const words = [];
  const marks = [];
  for (const token of tokens) {
    if ('word' in token) words.push(...token.word.split(' '));
    else marks.push({ at: words.length, path: pathOf(token.mark), used: false });
  }
  const places = align(review.words, words);
  const result = { points: 0, element: 0, word: 0, near: 0, extra: 0, misses: [] };
  for (const point of review.points) {
    result.points++;
    const place = places[point.word];
    const near = marks.filter(mark => !mark.used && mark.path === wanted[point.selector] && Math.abs(mark.at - place) <= 4);
    const mark = near.sort((a, b) => Math.abs(a.at - place) - Math.abs(b.at - place))[0];
    if (!mark) {
      result.misses.push(`${review.id} ${point.selector} (${point.how}, ${(point.settles - point.begins).toFixed(2)} s)`);
      continue;
    }
    mark.used = true;
    result.element++;
    if (mark.at === place) result.word++;
    if (Math.abs(mark.at - place) <= 1) result.near++;
  }
  result.extra = marks.filter(mark => !mark.used).length;
  return result;
}

export function add(results) {
  const sum = { points: 0, element: 0, word: 0, near: 0, extra: 0, misses: [] };
  for (const result of results) for (const key of Object.keys(sum)) sum[key] = sum[key].concat?.(result[key]) ?? sum[key] + result[key];
  return sum;
}

export function report({ points, element, word, near, extra }) {
  const share = count => `${((100 * count) / points).toFixed(1)} %`;
  return `${points} things pointed at: right element ${share(element)}, also at the right word ${share(word)}, within one word ${share(near)}; ${extra} marks too many (${share(extra)})`;
}
