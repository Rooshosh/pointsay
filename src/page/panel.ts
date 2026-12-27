/** Shows what was said, with the marks in it, and lets the person put it right. */
import { LANGUAGES } from '../shared/languages.js';
import { sourceText, toMarkdown } from '../shared/markdown.js';
import type { Mark, Review, Token } from '../shared/types.js';
import { h, icon } from './dom.js';
import { whisperCode } from './language.js';
import type { Pins } from './pins.js';

const CROSS = 'M6 6l12 12M18 6L6 18';
/** Long enough to start correcting, short enough for those who do nothing. */
const SEND_AFTER = 6;

export interface PanelActions {
  onCorrect(tokens: Token[]): Promise<void>;
  onCopy(): void;
  onSend(): void;
  onLanguage(language: string): void;
  onAgain(): void;
  onClose(): void;
}

export class Panel {
  readonly root = h('section', { class: 'panel', role: 'dialog', 'aria-label': 'Spoken review' });
  private readonly state = h('span', { class: 'state', role: 'status' });
  private readonly said = h('div', { class: 'said' });
  private readonly things = h('ol', { class: 'things' });
  private readonly foot = h('div', { class: 'foot' });
  private readonly summary = h('span', { class: 'grow' });
  private tokens: Token[];
  private countdown: number | undefined;
  /** Copied, sent or about to be. */
  private handled = false;
  private touched = false;
  private sent = false;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly review: Review,
    private readonly pins: Pins,
    private readonly actions: PanelActions,
  ) {
    this.tokens = [...review.tokens];
    const close = h('button', { class: 'quiet', 'aria-label': 'Close', title: 'Close', onclick: () => actions.onClose() }, icon(CROSS));
    this.root.append(h('div', { class: 'head' }, this.summary, this.languages(), close), h('div', { class: 'scroll' }, this.said, this.things), this.foot);
    this.draw();
    this.offer();
    this.root.addEventListener('pointerdown', () => this.hold());
    this.root.addEventListener('keydown', () => this.hold());
  }

  /** An agent asked for this review and gets it, unless the person steps in. */
  agentWaits(): void {
    if (this.handled) return;
    this.handled = true;
    if (this.touched) this.hold();
    else this.count(SEND_AFTER);
  }

  close(): void {
    clearInterval(this.countdown);
  }

  /** Which language it was taken for, and a way to say that it was another. */
  private languages(): HTMLElement {
    const name = new Intl.DisplayNames(navigator.languages, { type: 'language', fallback: 'code' });
    const own = navigator.languages.map(whisperCode).filter(code => LANGUAGES.includes(code));
    const byName = (a: string, b: string) => name.of(a)!.localeCompare(name.of(b)!);
    const codes = new Set([...own, ...[...LANGUAGES].sort(byName)]);
    const option = (code: string) => h('option', { value: code, selected: code === this.review.language }, name.of(code)!);
    const select = h('select', { class: 'language', 'aria-label': 'Language spoken', title: 'Not what you spoke? Choose it here' }, ...[...codes].map(option));
    if (!this.review.language) select.prepend(h('option', { selected: true }, 'Language'));
    select.addEventListener('change', () => this.actions.onLanguage(select.value));
    return select;
  }

  private get marks(): Mark[] {
    const used = new Set(this.tokens.map(token => ('mark' in token ? token.mark : 0)));
    return this.review.marks.filter(mark => used.has(mark.number));
  }

  private draw(): void {
    const { marks } = this;
    const seconds = Math.max(1, Math.round(this.review.seconds));
    this.summary.textContent = `${seconds} s, ${marks.length} ${marks.length === 1 ? 'mark' : 'marks'}`;
    this.said.replaceChildren();
    if (!this.tokens.length) this.said.append(h('span', { class: 'soft' }, 'No words were heard. Is the right microphone chosen?'));
    this.tokens.forEach((token, index) => {
      this.said.append('word' in token ? this.word(token.word, index) : this.pin(token.mark), ' ');
    });
    this.things.replaceChildren(...marks.map(mark => this.thing(mark)));
    if (!marks.length) this.things.append(h('li', { class: 'none' }, 'Nothing marked. While you talk, click what you mean.'));
    this.pins.show(marks);
  }

  private pin(number: number): HTMLElement {
    const pin = h('span', { class: 'pin', 'data-mark': number }, String(number));
    this.follow(pin, number);
    return pin;
  }

  private thing({ number, target }: Mark): HTMLElement {
    const { source, selected, text } = target;
    const words = selected ?? text;
    const file = source && sourceText(source);
    const item = h(
      'li',
      { class: 'thing', 'data-mark': number },
      h('span', { class: 'pin' }, String(number)),
      h(
        'div',
        { class: 'what' },
        h('div', {}, h('span', { class: 'name' }, target.name), words && ` “${words}”`),
        // The end of a path says more than its start, so that is what stays when it is too long.
        h('div', { class: file ? 'where file' : 'where', title: file ?? target.path }, h('bdi', {}, file ?? target.path)),
      ),
      h('button', { class: 'quiet', title: 'Remove this mark', 'aria-label': `Remove mark ${number}`, onclick: () => this.remove(number) }, icon(CROSS)),
    );
    this.follow(item, number);
    item.addEventListener('click', event => (event.target as Element).closest('button') || this.pins.reveal(number));
    return item;
  }

  /** Pointing at a number shows it everywhere. */
  private follow(element: HTMLElement, number: number): void {
    element.addEventListener('pointerenter', () => this.light(number));
    element.addEventListener('pointerleave', () => this.light(undefined));
  }

  private light(number: number | undefined): void {
    this.pins.light(number);
    for (const element of this.root.querySelectorAll<HTMLElement>('[data-mark]')) {
      element.classList.toggle('lit', element.dataset.mark === String(number));
    }
  }

  private word(text: string, index: number): HTMLElement {
    const word = h('span', { class: 'word', role: 'button', tabindex: index === this.firstWord() ? 0 : -1, title: 'Click to correct' }, text);
    word.addEventListener('click', () => this.edit(word, index));
    word.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.edit(word, index);
      }
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const words = [...this.said.querySelectorAll<HTMLElement>('.word')];
      words[words.indexOf(word) + step]?.focus();
    });
    return word;
  }

  private firstWord(): number {
    return this.tokens.findIndex(token => 'word' in token);
  }

  private edit(word: HTMLElement, index: number): void {
    const before = word.textContent!;
    const field = h('input', { class: 'field', 'aria-label': `Correct “${before}”`, spellcheck: 'false' });
    // Browsers that know field-sizing do this better by themselves.
    const fit = () => CSS.supports('field-sizing', 'content') || (field.style.width = `${Math.max(2, field.value.length + 1)}ch`);
    field.value = before;
    fit();
    word.replaceWith(field);
    field.focus();
    field.select();

    let finished = false;
    const finish = (keep: boolean) => {
      if (finished) return;
      finished = true;
      const text = field.value.replace(/\s+/g, ' ').trim();
      if (!keep || text === before) return field.replaceWith(word);
      this.change(this.tokens.flatMap((token, i) => (i !== index ? [token] : text ? [{ word: text }] : [])));
    };
    field.addEventListener('input', fit);
    field.addEventListener('blur', () => finish(true));
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === 'Escape') finish(event.key === 'Enter');
    });
  }

  private remove(number: number): void {
    this.change(this.tokens.filter(token => !('mark' in token) || token.mark !== number));
  }

  private change(tokens: Token[]): void {
    this.tokens = tokens;
    this.draw();
    this.saving = this.actions.onCorrect(tokens).catch(error => this.say(error.message));
  }

  private offer(state = ''): void {
    this.state.textContent = state;
    const copy = h('button', { class: 'act main', onclick: () => void this.copy(copy) }, 'Copy for your agent');
    this.foot.replaceChildren(this.state, h('button', { class: 'act', onclick: () => this.actions.onAgain() }, 'Again'), copy);
  }

  private async copy(button: HTMLElement): Promise<void> {
    // Made here and not fetched: browsers let a page write to the clipboard only straight after the click.
    const text = toMarkdown({ ...this.review, tokens: this.tokens, marks: this.marks });
    if (await writeClipboard(text, this.root)) {
      button.textContent = 'Copied';
      setTimeout(() => (button.textContent = 'Copy for your agent'), 1600);
      await this.saving;
      this.handled = this.sent = true;
      this.actions.onCopy();
    } else {
      this.say('The browser would not copy this.');
    }
  }

  private count(seconds: number): void {
    const hold = h('button', { class: 'act' }, 'Wait');
    const send = h('button', { class: 'act main', onclick: () => void this.send() }, 'Send now');
    const say = () => (this.state.textContent = `Your agent gets this in ${seconds} s`);
    say();
    this.foot.replaceChildren(this.state, hold, send);
    this.countdown = window.setInterval(() => {
      seconds -= 1;
      if (seconds > 0) say();
      else void this.send();
    }, 1000);
  }

  /** Whoever touches the panel wants to change something first. */
  private hold(): void {
    this.touched = true;
    if (!this.handled || this.sent) return;
    clearInterval(this.countdown);
    this.countdown = undefined;
    this.say('Your agent waits for you');
    this.foot.replaceChildren(this.state, h('button', { class: 'act main', onclick: () => void this.send() }, 'Send'));
  }

  private async send(): Promise<void> {
    this.sent = true;
    clearInterval(this.countdown);
    this.countdown = undefined;
    await this.saving;
    this.actions.onSend();
    this.offer('Sent to your agent');
  }

  private say(text: string): void {
    this.state.textContent = text;
  }
}

async function writeClipboard(text: string, inside: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No permission, or the page is not the focused one: the old way still works from a click.
    const area = h('textarea', { 'aria-hidden': 'true' });
    area.value = text;
    area.style.cssText = 'position: fixed; opacity: 0';
    inside.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}
