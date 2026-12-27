/**
 * Finds where the pointer rests, and where it goes over one thing again and again. What of that becomes a mark is
 * decided later, when the words are known (see marks.ts). Knows nothing about the page, so that recorded movements can
 * be replayed through it.
 */

/** The pointer rests when it stays within this many pixels. */
const RADIUS = 14;
export const SHORTEST_REST = 120;
/** How far back to look for where the pointer came from, in milliseconds. */
const CAME_FROM = 900;

/**
 * Circling, wiggling and underlining: over the same small ground again and again, in a short time.
 *
 * Strict, because an idle hand goes back and forth too. On one person who was not told to point, two and a half times
 * over the same ground gave 0.9 circles a minute, three times 0.6, four times 0.25, and with four turns as well 0.2.
 * Whoever is not noticed can still click.
 */
const CIRCLE = {
  within: 2500,
  /** Pixels: the way, the space it has to go beyond, and what counts as a step at all. */
  way: 80,
  space: 14,
  step: 3,
  /** How often the way is longer than the space. */
  times: 4,
  turns: 4,
  /** A turn takes back this share of the longer side of the space. */
  turn: 0.4,
};

export interface Rest<T> {
  kind: 'rest' | 'circle';
  start: number;
  end: number;
  target: T;
  /** How far away the pointer was shortly before. */
  travel: number;
}

interface Sample<T> {
  time: number;
  x: number;
  y: number;
  target: T;
}

export class RestFinder<T> {
  /** Where the pointer settled, if it has. */
  private anchor: (Sample<T> & { travel: number }) | undefined;
  /** Where it was lately. */
  private trail: Sample<T>[] = [];
  /** The same, thinned out, since it came onto the target it is on. */
  private strokes: Sample<T>[] = [];
  private circled = false;

  /** @param small says whether something is small enough to be circled. Nobody circles within a thing as large as the page. */
  constructor(
    private readonly emit: (rest: Rest<T>) => void,
    private readonly small: (target: T) => boolean,
  ) {}

  /** The pointer is at this place, over this target. */
  move(time: number, x: number, y: number, target: T): void {
    const now = { time, x, y, target };
    const { anchor } = this;
    if (this.strokes[0]?.target !== target) this.endStrokes();
    if (anchor && (anchor.target !== target || distance(anchor, now) > RADIUS)) this.settle(time);
    while (this.trail[0]?.time < time - CAME_FROM) this.trail.shift();
    this.anchor ??= { ...now, travel: Math.max(0, ...this.trail.map(before => distance(before, now))) };
    this.trail.push(now);
    this.follow(now);
  }

  /** The pointer left the page, the page scrolled or the recording ended. */
  leave(time: number): void {
    this.settle(time);
    this.endStrokes();
  }

  /** The rest that is going on now, if it is long enough to be one. */
  current(time: number): Rest<T> | undefined {
    if (!this.anchor || time - this.anchor.time < SHORTEST_REST) return undefined;
    const { time: start, target, travel } = this.anchor;
    return { kind: 'rest', start, end: time, target, travel };
  }

  private settle(time: number): void {
    const rest = this.current(time);
    if (rest) this.emit(rest);
    this.anchor = undefined;
  }

  private endStrokes(): void {
    this.strokes = [];
    this.circled = false;
  }

  /** Has it been over the same ground again and again? Said at once, so that the person sees that it was noticed. */
  private follow(now: Sample<T>): void {
    const { strokes } = this;
    const last = strokes.at(-1);
    if (last && distance(last, now) < CIRCLE.step) return;
    strokes.push(now);
    while (strokes[0].time < now.time - CIRCLE.within) strokes.shift();
    if (this.circled || !this.small(now.target)) return;
    let way = 0;
    for (let i = 1; i < strokes.length; i++) way += distance(strokes[i - 1], strokes[i]);
    if (way < CIRCLE.way) return;
    const [xs, ys] = [strokes.map(({ x }) => x), strokes.map(({ y }) => y)];
    const [width, height] = [extent(xs), extent(ys)];
    const space = Math.hypot(width, height);
    if (space < CIRCLE.space || way < CIRCLE.times * space) return;
    if (countTurns(width > height ? xs : ys, CIRCLE.turn * Math.max(width, height)) < CIRCLE.turns) return;
    this.circled = true;
    this.emit({ kind: 'circle', start: strokes[0].time, end: now.time, target: now.target, travel: 0 });
  }
}

const extent = (values: number[]) => Math.max(...values) - Math.min(...values);

/** How often something goes back by at least so much from as far as it had come. */
export function countTurns(values: number[], least: number): number {
  let turns = 0;
  let direction = 0;
  let furthest = values[0];
  for (const value of values) {
    const back = (value - furthest) * (direction || 1);
    if (!direction) {
      if (Math.abs(value - furthest) < least) continue;
      direction = Math.sign(value - furthest);
      furthest = value;
    } else if (back >= 0) {
      furthest = value;
    } else if (-back >= least) {
      turns++;
      direction = -direction;
      furthest = value;
    }
  }
  return turns;
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
