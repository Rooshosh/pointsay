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

/** Circling, wiggling and underlining: a long way within a small space, several times over, in a short time. */
const CIRCLE = { within: 2500, way: 80, times: 2.5, space: 14, step: 3 };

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
    const xs = strokes.map(({ x }) => x);
    const ys = strokes.map(({ y }) => y);
    const space = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (space < CIRCLE.space || way < CIRCLE.times * space) return;
    this.circled = true;
    this.emit({ kind: 'circle', start: strokes[0].time, end: now.time, target: now.target, travel: 0 });
  }
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
