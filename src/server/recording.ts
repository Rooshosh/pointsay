/** One recording: sound and gestures come in while the person talks, words are made along the way. */
import { placeMarks } from '../shared/marks.js';
import type { Gesture, Review, Word } from '../shared/types.js';
import { Resampler } from '../speech/resample.js';
import { FRAME, Segmenter, type Segment } from '../speech/segments.js';
import type { Speech } from './speech.js';

export interface RecordingStart {
  url: string;
  viewport: { width: number; height: number };
  /** Language codes the browser asks for. */
  languages: string[];
}

/** So much of somebody talking is enough to tell the language. */
const LANGUAGE_SECONDS = 2.5;

/** Two seconds: what is not there by then will not come. */
const MOST_EARLY = 8;

/** The sound of one page. A page load ends it and the next page starts another. */
interface Take {
  resampler: Resampler;
  segmenter: Segmenter;
  /** When its first sample was heard, in milliseconds since 1970. */
  began: number;
  /** How many samples are through, and pieces that came before their turn, by their first sample. */
  received: number;
  early: Map<number, Int16Array>;
  heard: { segment: Segment; words: Promise<Word[]> }[];
}

export class Recording {
  readonly began = Date.now();
  lastSeen = Date.now();
  /** The person pressed stop; from here on nobody else may end it. */
  stopped = false;
  private ended: number | undefined;
  private readonly takes = new Map<string, Take>();
  private readonly gestures: Gesture[] = [];
  private language: Promise<string> | undefined;

  constructor(
    readonly id: string,
    private readonly start: RecordingStart,
    private readonly speech: Speech,
    /** Set when the person has chosen a language. */
    private readonly fixedLanguage: string | undefined,
  ) {}

  /**
   * @param began the page's best estimate so far of when the first sample of this take was heard
   * @param from the number of the first of these samples: requests may overtake each other or get lost
   */
  addSound(name: string, rate: number, began: number, from: number, samples: Int16Array): void {
    this.lastSeen = Date.now();
    let take = this.takes.get(name);
    if (!take) {
      take = { resampler: new Resampler(rate), segmenter: new Segmenter(), began, received: 0, early: new Map(), heard: [] };
      this.takes.set(name, take);
    }
    // Sound can only be reported late, so the earliest estimate is the best one.
    take.began = Math.min(take.began, began);
    take.early.set(from, samples);
    this.takeInOrder(take, take.early.size > MOST_EARLY);
    // Asked as early as possible, so that nobody has to wait for it later.
    const enough = !this.language && take.segmenter.peek(LANGUAGE_SECONDS);
    if (enough) this.language = this.findLanguage(enough);
  }

  /** @param giveUp do not wait for what is missing: silence takes its place, so that all later words keep their time */
  private takeInOrder(take: Take, giveUp: boolean): void {
    for (const from of [...take.early.keys()].sort((a, b) => a - b)) {
      if (from > take.received && !giveUp) return;
      const samples = take.early.get(from)!;
      take.early.delete(from);
      if (from < take.received) continue; // it was given up before it came
      const sound = new Float32Array(from - take.received + samples.length);
      sound.set(Float32Array.from(samples, sample => sample / 32768), from - take.received);
      take.received = from + samples.length;
      this.hear(take, take.segmenter.push(take.resampler.push(sound)));
    }
  }

  addGestures(gestures: Gesture[]): void {
    this.lastSeen = Date.now();
    this.gestures.push(...gestures);
  }

  get gestureCount(): number {
    return this.gestures.length;
  }

  /** Waits for the last words and puts everything together. */
  async finish(): Promise<Review> {
    this.ended ??= Date.now();
    const words = await this.words();
    const { url, viewport } = this.start;
    const seconds = (this.ended - this.began) / 1000;
    const language = (await this.language) ?? '';
    return { id: this.id, url, viewport, seconds, language, ...placeMarks(words, this.gestures) };
  }

  /** Everything that was said, in order. Nothing may be added after this. */
  async words(): Promise<Word[]> {
    const words: Word[] = [];
    for (const take of this.takes.values()) {
      this.takeInOrder(take, true);
      this.hear(take, take.segmenter.finish());
      for (const part of take.heard) {
        // Tried again once: the model may have been out of reach when this was said.
        for (const word of await part.words.catch(() => this.transcribe(part.segment))) {
          words.push({ text: word.text, start: take.began + word.start * 1000, end: take.began + word.end * 1000 });
        }
      }
    }
    return words.sort((a, b) => a.start - b.start);
  }

  private hear(take: Take, segments: Segment[]): void {
    for (const segment of segments) {
      const words = this.transcribe(segment);
      words.catch(() => {}); // finish() reports it
      take.heard.push({ segment, words });
    }
  }

  /** @returns words with seconds from the start of the take */
  private async transcribe({ sound, start, speech }: Segment): Promise<Word[]> {
    this.language ??= this.findLanguage(sound);
    const language = await this.language;
    const words = dropInvented(await this.speech.words(sound, language), speech);
    // Whisper now and then stops in the middle. Where somebody talks and there are no words, it has to listen again.
    for (const { from, to } of findUnheard(words, speech)) {
      const part = await this.speech.words(sound.slice(from * FRAME, to * FRAME), language);
      const shifted = part.map(word => ({ text: word.text, start: word.start + from / 50, end: word.end + from / 50 }));
      words.push(...dropInvented(shifted, speech));
    }
    words.sort((a, b) => a.start - b.start);
    return words.map(word => ({ text: word.text, start: start + word.start, end: start + word.end }));
  }

  private findLanguage(sound: Float32Array): Promise<string> {
    if (this.fixedLanguage) return Promise.resolve(this.fixedLanguage);
    const found = this.speech.language(sound, this.start.languages);
    found.catch(() => (this.language = undefined)); // asked again with the next piece
    return found;
  }
}

/** Whisper sometimes makes up words where nobody talks, or says one word over and over. */
export function dropInvented<T extends { text: string; start: number; end: number }>(words: T[], speech: boolean[]): T[] {
  return words.filter((word, i) => {
    const from = Math.max(0, Math.floor(word.start * 50) - 15);
    const heard = speech.slice(from, Math.ceil(word.end * 50) + 10).some(Boolean);
    const repeated = i >= 4 && [1, 2, 3, 4].every(back => words[i - back].text === word.text);
    return heard && !repeated;
  });
}

/** Shorter than this it may be a cough, or a word that is a little longer than Whisper thinks. */
const UNHEARD_FRAMES = 50;

/** @returns stretches, in frames of 20 ms, where somebody talks for a second or more and no word was found */
export function findUnheard(words: { start: number; end: number }[], speech: boolean[]): { from: number; to: number }[] {
  const found = [];
  const edges = [...words.map(word => ({ from: Math.round(word.start * 50), to: Math.round(word.end * 50) })), { from: speech.length, to: speech.length }];
  let covered = 0;
  for (const { from, to } of edges) {
    const talking = speech.slice(covered, from).filter(Boolean).length;
    if (talking >= UNHEARD_FRAMES) found.push({ from: covered, to: from });
    covered = Math.max(covered, to);
  }
  return found;
}
