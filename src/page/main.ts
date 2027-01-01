/** The button in the corner, and what happens after it is pressed. */
import type { Review } from '../shared/types.js';
import { api, Gone, PRIVACY } from './api.js';
import { ClickGuard } from './clicks.js';
import { now } from './clock.js';
import { h } from './dom.js';
import { rememberAttributes } from './frameworks.js';
import { whisperCode } from './language.js';
import { Panel } from './panel.js';
import { Pins } from './pins.js';
import { PointerWatch } from './pointer.js';
import { SoundSource } from './sound.js';
import { css, pointingCss } from './styles.js';

/** Outlives a page load within the site, but not the tab. */
const RECORDING = 'pointsay-recording';
const REVIEW = 'pointsay-review';
const SIDE = 'pointsay-side';
/** Only when the person chose one. */
const LANGUAGE = 'pointsay-language';
const SEND_EVERY = 250;
/** Longer than this after the last word nobody should have to wait for the microphone, in milliseconds. */
const LONGEST_LAG = 1000;
/** Pixels, and less than there are between the note and the button. */
const NEAR_NOTE = 8;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const SHORTCUT = isMac ? '⌥S' : 'Alt+S';
/** A phone or a tablet: there is no key to press, and nothing to click. */
const byFinger = matchMedia('(hover: none) and (pointer: coarse)').matches;

type State = 'idle' | 'starting' | 'recording' | 'working';

class Pointsay {
  private readonly host = document.createElement('pointsay-ui');
  private readonly pins = new Pins();
  private readonly button = h('button', { class: 'talk', 'aria-label': 'Talk about this page' }, h('i', { class: 'bubble' }));
  private readonly row = h('div', { class: 'row' }, this.button);
  private readonly dock = h('div', { class: 'dock' }, this.row);
  private note: HTMLElement | undefined;
  private panel: Panel | undefined;
  private state: State = 'idle';
  private recording = '';
  /** A recording that is over but could not be turned into text yet. */
  private unwritten: string | undefined;
  private sound: SoundSource | undefined;
  private pointer: PointerWatch | undefined;
  private timer = 0;
  /** How much was marked, and when a click was last kept from the page. */
  private caught = 0;
  private heldBack = -Infinity;
  /** Our own button and panel are not part of the page. */
  private readonly isOurs = (element: Element) => element === this.host || element.getRootNode() === this.host.shadowRoot;
  private readonly clicks = new ClickGuard(this.isOurs);
  private readonly pointing = new CSSStyleSheet();

  constructor() {
    const root = this.host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    this.pointing.replaceSync(pointingCss);
    root.adoptedStyleSheets = [sheet];
    root.append(this.pins.root, this.dock);
    if (read(localStorage, SIDE) === 'left') this.dock.classList.add('left');

    this.button.addEventListener('click', () => void this.toggle());
    this.button.addEventListener('pointerenter', () => this.state === 'idle' && !this.panel && this.say(`Talk and point `, h('kbd', {}, SHORTCUT)));
    this.button.addEventListener('pointerleave', () => this.state === 'idle' && !this.panel && this.say());
    this.makeMovable();
    // Typing in the panel must not trigger the page's own shortcuts.
    for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'pointerdown', 'mousedown', 'click', 'focusin']) {
      this.host.addEventListener(type, event => event.stopPropagation());
    }
    addEventListener('keydown', event => this.onKey(event), true);
    addEventListener('pagehide', () => this.leavePage());
    addEventListener('pageshow', event => event.persisted && void this.resume());
  }

  attach(): void {
    const place = () => this.host.isConnected || document.documentElement.append(this.host);
    place();
    // Some frameworks throw out what they did not put there.
    new MutationObserver(place).observe(document.documentElement, { childList: true });
    void this.resume();
  }

  private onKey(event: KeyboardEvent): void {
    if (event.code === 'KeyS' && event.altKey && !event.ctrlKey && !event.metaKey && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      void this.toggle();
    } else if (event.key === 'Escape' && (this.state === 'recording' || this.unwritten)) {
      void this.cancel();
    }
  }

  private async toggle(): Promise<void> {
    if (this.state === 'idle' && this.unwritten) await this.writeDown(this.unwritten, Promise.resolve());
    else if (this.state === 'idle' && read(sessionStorage, RECORDING)) await this.resume(SoundSource.open);
    else if (this.state === 'idle') await this.start();
    else if (this.state === 'recording') await this.finish();
  }

  private async start(): Promise<void> {
    this.closePanel();
    this.setState('starting');
    this.say('Allow the microphone, then talk');
    try {
      const sound = await SoundSource.open();
      const viewport = { width: innerWidth, height: innerHeight };
      const languages = [...new Set(navigator.languages.map(whisperCode))];
      const language = read(localStorage, LANGUAGE);
      const { recording } = await api.start({ url: location.href, viewport, languages, language }).catch(error => {
        sound.close();
        throw error;
      });
      write(sessionStorage, RECORDING, JSON.stringify({ recording, began: Date.now() }));
      this.record(sound, recording, Date.now());
    } catch (error) {
      this.setState('idle');
      this.fail(explain(error as Error));
    }
  }

  /** Goes on with a recording that began on the page before, or shows the review that was open there. */
  private async resume(open = SoundSource.reopen): Promise<void> {
    const saved = read(sessionStorage, RECORDING);
    if (!saved) return this.reopen();
    const { recording, began } = JSON.parse(saved);
    this.setState('starting');
    // Firefox and Safari may ask for the microphone on every page.
    const asking = setTimeout(() => this.say('Allow the microphone to go on talking'), 1000);
    try {
      // Before asking anybody anything: every moment here is a word lost.
      const [sound, status] = await Promise.all([open(), api.status()]);
      if (status.recording === recording) return this.record(sound, recording, began);
      sound.close();
      this.forget();
      this.setState('idle');
      this.say();
    } catch (error) {
      this.setState('idle');
      const blocked = (error as Error).name === 'NotAllowedError';
      this.say(blocked ? `Press here${byFinger ? '' : ` or ${SHORTCUT}`} to go on talking` : 'Click anywhere to go on talking');
      if (!blocked) this.resumeOnPress();
    } finally {
      clearTimeout(asking);
    }
  }

  /** Some browsers make no sound on a new page before somebody has touched it. Any touch will do. */
  private resumeOnPress(): void {
    const listening = new AbortController();
    const go = (event: Event) => {
      if (event.target === this.host) return; // our button does this by itself
      listening.abort();
      if (this.state === 'idle') void this.resume(SoundSource.open);
    };
    for (const type of ['mousedown', 'keydown', 'touchend']) addEventListener(type, go, { capture: true, signal: listening.signal });
  }

  private record(sound: SoundSource, recording: string, began: number): void {
    this.sound = sound;
    this.recording = recording;
    this.setState('recording');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.pointing];
    this.pointer = new PointerWatch(this.clicks, this.isOurs, (element, acts) => {
      this.pins.catch(element);
      this.caught++;
      if (acts) this.heldBack = performance.now();
    });
    addEventListener('pointermove', this.stepAside, { capture: true, passive: true });
    const time = h('span', { class: 'time' }, '0:00');
    const hint = h('span', { class: 'soft' });
    this.say(time, hint);
    let ticks = 0;
    this.timer = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - began) / 1000);
      time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      hint.textContent = `  ${this.hint(seconds)}`;
      this.button.style.setProperty('--level', sound.level.toFixed(2));
      if (++ticks % 4 === 0) this.send();
    }, SEND_EVERY / 4);
  }

  /** What lies under the note can be clicked as anything else, and is seen as soon as the pointer comes near. */
  private readonly stepAside = ({ clientX: x, clientY: y }: PointerEvent): void => {
    const { note } = this;
    if (!note) return;
    const { left, right, top, bottom } = note.getBoundingClientRect();
    note.classList.toggle('aside', x > left - NEAR_NOTE && x < right + NEAR_NOTE && y > top - NEAR_NOTE && y < bottom + NEAR_NOTE);
  };

  /** The one thing worth knowing at this moment. */
  private hint(seconds: number): string {
    if (seconds > 5 && !this.sound?.heard) return 'I hear nothing. Is this the right microphone?';
    if (performance.now() - this.heldBack < 3000) return `Marked. ${byFinger ? 'Double-tap' : 'Double-click'} opens or presses it`;
    if (!this.caught || seconds < 6) return `Talk. ${byFinger ? 'Tap' : 'Click'} what you mean`;
    return byFinger ? 'Press again when you are done' : `${SHORTCUT} when you are done`;
  }

  private send(last = false): Promise<unknown> {
    const { sound, pointer, recording } = this;
    if (!sound || !pointer) return Promise.resolve();
    const heard = sound.collect();
    const gestures = pointer.collect();
    const sent = Promise.all([
      // First, since a page that is left lets only so much out.
      gestures.length > 0 && api.gestures(recording, gestures),
      heard && api.sound(recording, sound, heard.from, heard.samples),
    ]);
    sent.catch(error => this.state === 'recording' && !last && this.stopWith(error));
    return sent;
  }

  private stopWith(error: Error): void {
    this.stopListening();
    this.forget();
    this.setState('idle');
    this.fail(error.message);
  }

  private stopListening(): void {
    clearInterval(this.timer);
    removeEventListener('pointermove', this.stepAside, { capture: true });
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== this.pointing);
    this.pointer?.close();
    this.pins.clear();
    this.caught = 0;
    this.sound?.close();
  }

  private async finish(): Promise<void> {
    const { recording } = this;
    this.setState('working');
    // The microphone runs a little behind, and the last word must still arrive.
    const pressed = now();
    while (this.sound && this.sound.heardUntil < pressed && now() - pressed < LONGEST_LAG) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    this.stopListening();
    this.forget();
    const last = this.send();
    last.catch(() => {}); // seen below
    await this.writeDown(recording, last);
  }

  private async writeDown(recording: string, last: Promise<unknown>): Promise<void> {
    this.unwritten = undefined;
    this.setState('working');
    const progress = this.showProgress();
    try {
      await last;
      const { review, waiting } = await api.stop(recording);
      this.setState('idle');
      this.say();
      this.showReview(review, waiting > 0);
    } catch (error) {
      // Most likely the speech model is out of reach. What was said is still there.
      this.setState('idle');
      if (error instanceof Gone) return this.fail(error.message);
      this.unwritten = recording;
      this.fail(`${(error as Error).message}. Press the button to try again.`);
    } finally {
      clearInterval(progress);
      this.sound = this.pointer = undefined;
    }
  }

  private async cancel(): Promise<void> {
    this.unwritten = undefined;
    this.stopListening();
    this.forget();
    this.setState('idle');
    this.say();
    await api.cancel();
  }

  /** The first time, the speech model may still be on its way. */
  private showProgress(): number {
    this.say('Writing it down');
    const bar = h('i');
    const text = h('div');
    const loading = h('div', {}, text, h('div', { class: 'bar' }, bar));
    return window.setInterval(async () => {
      const { speech } = await api.status().catch(() => ({ speech: { state: 'ready' } as const }));
      if (this.state !== 'working') return;
      if (speech.state !== 'loading' || !speech.total) return void (loading.isConnected && this.say('Writing it down'));
      if (!loading.isConnected) this.say(loading);
      const megabytes = (bytes: number) => Math.round(bytes / 1e6);
      text.textContent = `Fetching the speech model, once: ${megabytes(speech.loaded)} of ${megabytes(speech.total)} MB. ${PRIVACY}`;
      bar.style.width = `${(100 * speech.loaded) / speech.total}%`;
    }, 300);
  }

  private showReview(review: Review, agentWaits: boolean): void {
    write(sessionStorage, REVIEW, review.id);
    this.closePanel(false);
    this.panel = new Panel(
      review,
      this.pins,
      {
        onCorrect: async tokens => void (await api.correct(review.id, tokens)),
        onCopy: () => void api.copied(review.id).catch(() => {}),
        onSend: () => void api.send(review.id).catch(() => {}),
        onLanguage: language => void this.hearAs(review, language),
        onAgain: () => {
          void api.discard(review.id).catch(() => {});
          void this.start();
        },
        onClose: () => {
          void api.send(review.id).catch(() => {});
          this.closePanel();
        },
      },
    );
    if (agentWaits) this.panel.agentWaits();
    this.dock.prepend(this.panel.root);
    this.watchAgents(this.panel);
  }

  /** It was taken for the wrong language. The next recordings are taken for this one right away. */
  private async hearAs(review: Review, language: string): Promise<void> {
    write(localStorage, LANGUAGE, language);
    this.closePanel();
    this.setState('working');
    this.say('Writing it down again');
    try {
      const again = await api.language(review.id, language);
      this.setState('idle');
      this.say();
      this.showReview(again.review, false);
    } catch (error) {
      this.setState('idle');
      this.showReview(review, false);
      this.fail((error as Error).message);
    }
  }

  /** An agent may begin to wait only after the person has finished. */
  private watchAgents(panel: Panel): void {
    const timer = setInterval(async () => {
      if (this.panel !== panel) return clearInterval(timer);
      if (document.hidden) return;
      const { waiting } = await api.status().catch(() => ({ waiting: 0 }));
      if (waiting) panel.agentWaits();
    }, 1500);
  }

  /** Hot reload may load the whole page anew while the panel is open. */
  private async reopen(): Promise<void> {
    const id = read(sessionStorage, REVIEW);
    if (!id) return;
    const { review } = await api.review(id).catch(() => ({ review: undefined }));
    if (review && this.state === 'idle') this.showReview(review, false);
  }

  private closePanel(forget = true): void {
    if (forget) write(sessionStorage, REVIEW, undefined);
    this.panel?.close();
    this.panel?.root.remove();
    this.panel = undefined;
    this.pins.clear();
  }

  private leavePage(): void {
    if (this.state !== 'recording') return;
    clearInterval(this.timer);
    this.pointer?.close();
    void this.send(true).catch(() => {});
    this.sound?.close();
    this.state = 'idle';
  }

  private forget(): void {
    write(sessionStorage, RECORDING, undefined);
  }

  private setState(state: State): void {
    this.state = state;
    this.dock.classList.toggle('recording', state === 'recording');
    this.dock.classList.toggle('working', state === 'working' || state === 'starting');
    this.button.setAttribute('aria-label', state === 'recording' ? 'Stop and write it down' : 'Talk about this page');
    this.button.setAttribute('aria-pressed', String(state === 'recording'));
  }

  private say(...content: (Node | string)[]): void {
    this.note?.remove();
    this.note = content.length ? h('div', { class: 'note', role: 'status' }, ...content) : undefined;
    if (this.note) this.row.prepend(this.note);
  }

  private fail(message: string): void {
    this.say(message);
    this.note!.classList.add('bad');
    const { note } = this;
    setTimeout(() => this.note === note && this.say(), 12_000);
  }

  /** Dragging the button takes it to the other side, for pages that have something in this corner. */
  private makeMovable(): void {
    let from: number | undefined;
    this.button.addEventListener('pointerdown', event => {
      from = event.clientX;
      this.button.setPointerCapture(event.pointerId);
    });
    this.button.addEventListener('pointerup', event => {
      if (from === undefined || Math.abs(event.clientX - from) < 60) return;
      const left = event.clientX < innerWidth / 2;
      this.dock.classList.toggle('left', left);
      write(localStorage, SIDE, left ? 'left' : undefined);
      this.button.addEventListener('click', event => event.stopImmediatePropagation(), { once: true, capture: true });
    });
  }
}

function explain(error: Error): string {
  if (error.name === 'NotAllowedError') return 'The microphone is blocked for this page. Allow it next to the address, then press again.';
  if (error.name === 'NotFoundError') return 'No microphone was found.';
  if (error.name === 'NotReadableError') return 'Another program holds the microphone.';
  return error.message;
}

/** Storage may be switched off; then recordings simply end with the page. */
function read(storage: Storage, key: string): string | undefined {
  try {
    return storage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function write(storage: Storage, key: string, value: string | undefined): void {
  try {
    if (value === undefined) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // see read()
  }
}

const already = Symbol.for('pointsay');
if (window === window.top && !(already in window)) {
  Object.defineProperty(window, already, { value: true });
  rememberAttributes();
  const pointsay = new Pointsay();
  // After the framework has taken over the page: some complain about elements they do not know.
  const attach = () => setTimeout(() => pointsay.attach(), read(sessionStorage, RECORDING) ? 0 : 50);
  if (document.readyState === 'complete' || read(sessionStorage, RECORDING)) attach();
  else addEventListener('load', attach);
}
