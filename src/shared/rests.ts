/**
 * Finds where the pointer rests. Generous on purpose: what counts as a mark is decided later, when the words are known
 * (see marks.ts). Knows nothing about the page, so that recorded movements can be replayed through it.
 */

/** The pointer rests when it stays within this many pixels. */
const RADIUS = 14;
/** Somebody who circles or underlines one thing points at it too, however much the pointer moves. */
const STAY = 550;
export const SHORTEST_REST = 120;

export interface Rest<T> {
  start: number;
  end: number;
  target: T;
}

interface Sample<T> {
  time: number;
  x: number;
  y: number;
  target: T;
}

export class RestFinder<T> {
  /** Where the pointer settled, if it has. */
  private anchor: Sample<T> | undefined;
  /** When the pointer came onto the target it is on. */
  private arrived: Sample<T> | undefined;
  /** When the pointer first came to rest on that target. */
  private settled: number | undefined;

  /** @param small says whether staying on a target is enough. On something as large as the page it is not. */
  constructor(
    private readonly emit: (rest: Rest<T>) => void,
    private readonly small: (target: T) => boolean,
  ) {}

  /** The pointer is at this place, over this target. */
  move(time: number, x: number, y: number, target: T): void {
    const now = { time, x, y, target };
    if (this.arrived && this.arrived.target !== target) this.leave(time);
    this.arrived ??= now;
    if (this.anchor && Math.hypot(x - this.anchor.x, y - this.anchor.y) > RADIUS) this.settle(time);
    this.anchor ??= now;
  }

  /** The pointer left the page, the page scrolled or the recording ended. */
  leave(time: number): void {
    this.settle(time);
    const { arrived } = this;
    if (arrived && time - arrived.time >= STAY && this.small(arrived.target)) {
      this.emit({ start: this.settled ?? arrived.time, end: time, target: arrived.target });
    }
    this.anchor = this.arrived = this.settled = undefined;
  }

  /** The rest that is going on now, if it is long enough to be one. */
  current(time: number): Rest<T> | undefined {
    if (!this.anchor || time - this.anchor.time < SHORTEST_REST) return undefined;
    return { start: this.anchor.time, end: time, target: this.anchor.target };
  }

  private settle(time: number): void {
    const rest = this.current(time);
    if (rest) {
      this.settled ??= rest.start;
      this.emit(rest);
    }
    this.anchor = undefined;
  }
}
