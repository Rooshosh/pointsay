/** One recording: sound and gestures come in while the person talks, words are made along the way. */
import { placeMarks } from '../shared/marks.js';
import type { Gesture, Review, Word } from '../shared/types.js';
import { Resampler } from '../speech/resample.js';
import { Segmenter, type Segment } from '../speech/segments.js';
import type { Speech } from './speech.js';

export interface RecordingStart {
  url: string;
  viewport: { width: number; height: number };
  /** Language codes the browser asks for. */
  languages: string[];
}

/** So much of somebody talking is enough to tell the language. */
const LANGUAGE_SECONDS = 2.5;

/** The sound of one page. A page load ends it and the next page starts another. */
interface Take {
  resampler: Resampler;
  segmenter: Segmenter;
  /** When its first sample was heard, in milliseconds since 1970. */
  began: number;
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

  /** @param began the page's best estimate so far of when the first sample of this take was heard */
  addSound(take: string, rate: number, began: number, samples: Int16Array): void {
    this.lastSeen = Date.now();
    let current = this.takes.get(take);
    if (!current) {
      current = { resampler: new Resampler(rate), segmenter: new Segmenter(), began, heard: [] };
      this.takes.set(take, current);
    }
    // Sound can only be reported late, so the earliest estimate is the best one.
    current.began = Math.min(current.began, began);
    const sound = Float32Array.from(samples, sample => sample / 32768);
    this.hear(current, current.segmenter.push(current.resampler.push(sound)));
    // Asked as early as possible, so that nobody has to wait for it later.
    const enough = !this.language && current.segmenter.peek(LANGUAGE_SECONDS);
    if (enough) this.language = this.findLanguage(enough);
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
    const words = await this.speech.words(sound, await this.language);
    return dropInvented(words, speech).map(word => ({ text: word.text, start: start + word.start, end: start + word.end }));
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
