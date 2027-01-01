/**
 * While somebody talks, a click means "this one" and does not reach the page: nobody should lose the page by pointing at
 * a link. The second click of a double-click goes through untouched, so opening and pressing things stays possible, also
 * without a keyboard. Keys work as ever.
 */
import { elementAt } from './dom.js';

const DOUBLE = 500;
const NEAR = 10;
const TEXT_FIELD = 'textarea, [contenteditable=""], [contenteditable=true], input:not([type=button], [type=checkbox], [type=color], [type=date], [type=file], [type=radio], [type=range], [type=reset], [type=submit], [type=time])';
/** Things that do something when clicked. */
const ACTIVE = 'a[href], button, input, select, label, summary, video, audio, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=switch], [onclick]';

export interface ClickListener {
  /** @param acts whether the page would have done something */
  onClick(event: PointerEvent, hit: Element, acts: boolean): void;
  /** @param used whether this was the second click on something that does something */
  onRelease(used: boolean): void;
}

export class ClickGuard {
  private listener: ClickListener | undefined;
  private last: { time: number; x: number; y: number } | undefined;
  /** Is the press that is going on kept from the page? */
  private holding = false;
  private used = false;
  private released = 0;
  /** A finger has come down. It may also be going to scroll. */
  private finger: (() => void) | undefined;

  /** Make it before the page's own scripts run, so that it hears everything first. */
  constructor(private readonly isOurs: (element: Element) => boolean) {
    addEventListener('pointerdown', event => this.press(event), true);
    addEventListener('mousedown', event => this.holding && this.hold(event, this.mayNotStart(event)), true);
    addEventListener('pointerup', event => this.release(event), true);
    addEventListener('pointercancel', () => (this.finger = this.last = undefined), true);
    addEventListener('mouseup', event => this.holding && this.hold(event, false), true);
    addEventListener('dragstart', event => this.holding && this.hold(event, true), true);
    // One that comes from a key, or from the page itself, has no count.
    addEventListener('click', event => this.holding && event.detail > 0 && this.hold(event, true), true);
  }

  start(listener: ClickListener): void {
    this.listener = listener;
  }

  stop(): void {
    this.listener = this.last = undefined;
    this.finger = undefined;
    this.holding = false;
  }

  private press(event: PointerEvent): void {
    this.holding = this.used = false;
    this.finger = undefined;
    clearTimeout(this.released);
    if (!this.listener || event.button !== 0 || !event.isPrimary) return;
    const { clientX: x, clientY: y, timeStamp: time } = event;
    const hit = elementAt(x, y);
    if (!hit || this.isOurs(hit)) return;
    const { last } = this;
    const isSecond = last && time - last.time < DOUBLE && Math.hypot(x - last.x, y - last.y) < NEAR;
    this.last = isSecond ? undefined : { time, x, y };
    const acts = !!hit.closest(ACTIVE) && !hit.closest(TEXT_FIELD);
    this.used = !!isSecond && acts;
    if (isSecond) return;
    this.holding = true;
    this.hold(event, false);
    if (event.pointerType === 'touch') this.finger = () => this.listener?.onClick(event, hit, acts);
    else this.listener.onClick(event, hit, acts);
  }

  private release(event: PointerEvent): void {
    if (this.holding) this.hold(event, false);
    this.finger?.();
    this.finger = undefined;
    const { used } = this;
    // Text is selected only after this event, and a second press may change it again.
    this.released = window.setTimeout(() => this.listener?.onRelease(used));
  }

  /** The caret may go into a field and text may be selected, but no list folds out and nothing takes the focus. */
  private mayNotStart(event: Event): boolean {
    const hit = event.composedPath()[0];
    return hit instanceof Element && !!hit.closest(ACTIVE) && !hit.closest(TEXT_FIELD) && !hit.closest('a[href], label, summary');
  }

  private hold(event: Event, entirely: boolean): void {
    event.stopImmediatePropagation();
    if (entirely) event.preventDefault();
  }
}
