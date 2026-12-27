/**
 * Finds where the pointer rests. What of that becomes a mark is decided later, when the words are known (see marks.ts).
 * Knows nothing about the page, so that recorded movements can be replayed through it.
 */

/** The pointer rests when it stays within this many pixels. */
const RADIUS = 14;
export const SHORTEST_REST = 120;
/** How far back to look for where the pointer came from, in milliseconds. */
const CAME_FROM = 900;

export interface Rest<T> {
  kind: 'rest';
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

  constructor(private readonly emit: (rest: Rest<T>) => void) {}

  /** The pointer is at this place, over this target. */
  move(time: number, x: number, y: number, target: T): void {
    const now = { time, x, y, target };
    const { anchor } = this;
    if (anchor && (anchor.target !== target || distance(anchor, now) > RADIUS)) this.settle(time);
    while (this.trail[0]?.time < time - CAME_FROM) this.trail.shift();
    this.anchor ??= { ...now, travel: Math.max(0, ...this.trail.map(before => distance(before, now))) };
    this.trail.push(now);
  }

  /** The pointer left the page, the page scrolled or the recording ended. */
  leave(time: number): void {
    this.settle(time);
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
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
