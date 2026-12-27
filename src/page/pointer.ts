/** Watches where the person points, and turns it into gestures on elements. The page notices nothing. */
import { RestFinder, SHORTEST_REST, type Rest } from '../shared/rests.js';
import type { SentGesture } from './api.js';
import { now, timeOf } from './clock.js';
import { describe, type Described } from './describe.js';
import { elementAt } from './dom.js';
import { isBackdrop, isSmall, meant } from './meaning.js';

const FRESH = 2000;

export class PointerWatch {
  private readonly finder = new RestFinder<Element>(rest => this.add(rest), isSmall);
  private gestures: SentGesture[] = [];
  private at: { x: number; y: number } | undefined;
  private lastHit: { hit: Element; meant: Element } | undefined;
  /** What an element was like when it was pointed at. A click may change or remove it. */
  private readonly seen = new WeakMap<Element, { time: number; target: Described }>();
  private readonly stop = new AbortController();
  private readonly timer: number;
  private scrolled = 0;
  /** When the button last went down, which is where a selection begins. */
  private pressed = 0;
  private selected = '';

  /** @param onRest called while the pointer rests on something, for showing that it was noticed */
  constructor(
    private readonly ourselves: Element,
    private readonly onRest: (element: Element, time: number) => void,
  ) {
    const options = { capture: true, passive: true, signal: this.stop.signal };
    addEventListener('pointermove', event => this.move(event), options);
    addEventListener('pointerdown', event => this.click(event), options);
    addEventListener('pointerup', () => setTimeout(() => this.select()), options);
    addEventListener('scroll', () => this.scroll(), options);
    document.documentElement.addEventListener('pointerleave', () => this.finder.leave(now()), options);
    this.timer = window.setInterval(() => this.look(), 60);
  }

  collect(): SentGesture[] {
    const { gestures } = this;
    this.gestures = [];
    return gestures;
  }

  close(): void {
    this.finder.leave(now());
    this.stop.abort();
    clearInterval(this.timer);
  }

  private move(event: PointerEvent): void {
    this.at = { x: event.clientX, y: event.clientY };
    this.point(timeOf(event));
  }

  private point(time: number): void {
    if (!this.at) return;
    const { x, y } = this.at;
    const hit = elementAt(x, y);
    if (!hit || this.isOurs(hit)) return this.finder.leave(time);
    if (this.lastHit?.hit !== hit) this.lastHit = { hit, meant: meant(hit) };
    if (isBackdrop(this.lastHit.meant)) return this.finder.leave(time);
    this.finder.move(time, x, y, this.lastHit.meant);
  }

  /** What is under a resting pointer changes when the page scrolls. */
  private scroll(): void {
    this.finder.leave(now());
    this.scrolled = now();
  }

  /** A pointer at rest sends no events, so somebody has to look. */
  private look(): void {
    const time = now();
    if (this.scrolled) {
      if (time - this.scrolled < 120) return;
      this.scrolled = 0;
      this.point(time);
    }
    const rest = this.finder.current(time);
    if (!rest?.target.isConnected) return;
    if (rest.end - rest.start >= SHORTEST_REST) this.describe(rest.target, rest.start);
    this.onRest(rest.target, rest.end - rest.start);
  }

  /** Our own button and panel are not part of the page. */
  private isOurs(element: Element): boolean {
    return element === this.ourselves || element.getRootNode() === this.ourselves.shadowRoot;
  }

  private click(event: PointerEvent): void {
    const hit = elementAt(event.clientX, event.clientY);
    if (!hit || this.isOurs(hit)) return;
    const element = meant(hit);
    const time = (this.pressed = timeOf(event));
    if (isBackdrop(element)) return;
    this.gestures.push({ kind: 'click', start: time, end: time, target: this.describe(element, time) });
  }

  private select(): void {
    const selection = getSelection();
    const text = selection?.toString().trim() ?? '';
    const isNew = text !== this.selected;
    this.selected = text;
    if (!isNew || !text || !selection?.rangeCount) return;
    const { commonAncestorContainer: container } = selection.getRangeAt(0);
    const inside = container instanceof Element ? container : container.parentElement;
    if (!inside) return;
    const target = describe(meant(inside), text);
    target.key += ` "${text}"`;
    this.gestures.push({ kind: 'selection', start: this.pressed, end: now(), target });
  }

  private add({ start, end, target: element }: Rest<Element>): void {
    const known = this.seen.get(element);
    if (!known && !element.isConnected) return;
    this.gestures.push({ kind: 'rest', start, end, target: this.describe(element, start) });
  }

  private describe(element: Element, since: number): Described {
    const known = this.seen.get(element);
    if (known && (known.time >= since || now() - known.time < FRESH || !element.isConnected)) return known.target;
    const target = describe(element);
    // An element that moves keeps its first name, and with it its number.
    if (known) target.key = known.target.key;
    this.seen.set(element, { time: now(), target });
    return target;
  }
}
