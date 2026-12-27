/** The marks on the page itself. They follow their elements while the page scrolls and changes. */
import type { Mark, Target } from '../shared/types.js';
import { findPath } from './describe.js';
import { h } from './dom.js';

interface Pin {
  mark: Mark;
  frame: HTMLElement;
  element?: Element;
}

export class Pins {
  readonly root = h('div', { class: 'over' });
  private pins: Pin[] = [];
  private running = false;
  private shown: Element | undefined;

  show(marks: Mark[]): void {
    this.clear();
    this.pins = marks.map(mark => {
      const pin = h('span', { class: 'pin' }, String(mark.number));
      pin.style.animationDelay = `${mark.number * 60}ms`; // not as an attribute: a page's policy may forbid that
      const frame = h('div', { class: 'frame', hidden: true }, pin);
      this.root.append(frame);
      return { mark, frame };
    });
    if (this.pins.length && !this.running) {
      this.running = true;
      this.follow();
    }
  }

  clear(): void {
    this.pins = [];
    this.root.replaceChildren();
  }

  light(number: number | undefined): void {
    for (const { mark, frame } of this.pins) frame.classList.toggle('lit', mark.number === number);
  }

  /** Brings the element into view, if it is on this page. */
  reveal(number: number): void {
    const element = this.pins.find(pin => pin.mark.number === number)?.element;
    if (!element) return;
    const { top, bottom } = element.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight) element.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /** While somebody talks: shows for a moment that this was noticed. */
  flash(element: Element): void {
    if (element === this.shown) return;
    this.shown = element;
    const frame = h('div', { class: 'frame seen' }, h('i', { class: 'bubble' }));
    place(frame, element);
    this.root.append(frame);
    frame.addEventListener('animationend', event => event.target === frame && frame.remove());
  }

  forgetFlash(): void {
    this.shown = undefined;
  }

  private follow = (): void => {
    if (!this.pins.length) {
      this.running = false;
      return;
    }
    for (const pin of this.pins) {
      if (!pin.element?.isConnected) pin.element = find(pin.mark.target);
      pin.frame.hidden = !pin.element || !place(pin.frame, pin.element);
    }
    requestAnimationFrame(this.follow);
  };
}

function find({ page, path }: Target): Element | undefined {
  return page === location.pathname + location.search ? findPath(path) : undefined;
}

/** @returns whether there is anything to see */
function place(frame: HTMLElement, element: Element): boolean {
  const { x, y, width, height } = element.getBoundingClientRect();
  if (!width || !height) return false;
  frame.style.transform = `translate(${x - 3}px, ${y - 3}px)`;
  frame.style.width = `${width + 6}px`;
  frame.style.height = `${height + 6}px`;
  frame.classList.toggle('below', y < 26);
  return true;
}
