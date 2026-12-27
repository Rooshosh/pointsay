/**
 * Cuts sound at pauses while it comes in, so that the text is nearly done when the person stops talking.
 * Whisper reads at most 30 s at once and always pays for 30 s, so pieces should not be tiny either.
 */
import { RATE } from './resample.js';

/** 20 ms, in samples. */
export const FRAME = RATE / 50;
const MIN_SECONDS = 7; // cuts after 3 or 5 s got more words wrong
const MAX_SECONDS = 26;
const PAUSE_FRAMES = 20;
const MARGIN_FRAMES = 15;
const QUIETEST = 0.0012;
const ABOVE_NOISE = 3.2;

export interface Segment {
  sound: Float32Array;
  /** Seconds from the start of the sound. */
  start: number;
  /** For each 20 ms of `sound`: is somebody talking? */
  speech: boolean[];
}

export class Segmenter {
  private samples = new Float32Array(RATE * 30);
  private length = 0;
  /** Samples before `samples[0]` that are already handed out. */
  private dropped = 0;
  private levels: number[] = [];

  push(sound: Float32Array): Segment[] {
    if (this.length + sound.length > this.samples.length) {
      const larger = new Float32Array((this.length + sound.length) * 2);
      larger.set(this.samples.subarray(0, this.length));
      this.samples = larger;
    }
    this.samples.set(sound, this.length);
    this.length += sound.length;
    while ((this.levels.length + 1) * FRAME <= this.length) {
      const from = this.levels.length * FRAME;
      this.levels.push(level(this.samples.subarray(from, from + FRAME)));
    }

    const segments: Segment[] = [];
    for (let cut = this.findCut(); cut; cut = this.findCut()) segments.push(...this.take(cut));
    return segments;
  }

  /** What was heard since the last cut, once it holds this many seconds of somebody talking. */
  peek(seconds: number): Float32Array | undefined {
    if (this.levels.length < seconds * 50 || this.speech().filter(Boolean).length < seconds * 50) return undefined;
    return this.samples.slice(0, this.length);
  }

  finish(): Segment[] {
    return this.take(this.levels.length);
  }

  private findCut(): number | undefined {
    const frames = this.levels.length;
    if (frames < MIN_SECONDS * 50) return undefined;
    const speech = this.speech();
    let quiet = 0;
    for (let i = 0; i < frames; i++) {
      quiet = speech[i] ? 0 : quiet + 1;
      if (quiet === PAUSE_FRAMES && i > MIN_SECONDS * 50) return i - PAUSE_FRAMES / 2;
    }
    if (frames < MAX_SECONDS * 50) return undefined;
    // Nobody paused. The quietest fifth of a second in the later half is the least bad place.
    let best = frames;
    let bestLevel = Infinity;
    for (let i = (MAX_SECONDS * 50) / 2; i + 10 < frames; i++) {
      const around = this.levels.slice(i, i + 10).reduce((sum, value) => sum + value, 0);
      if (around < bestLevel) [best, bestLevel] = [i + 5, around];
    }
    return best;
  }

  private speech(): boolean[] {
    const sorted = [...this.levels].sort((a, b) => a - b);
    const noise = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
    // Somebody who never pauses would otherwise count as their own background noise.
    const loud = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
    const threshold = Math.max(QUIETEST, Math.min(noise * ABOVE_NOISE, loud * 0.3));
    return this.levels.map(value => value > threshold);
  }

  private take(frames: number): Segment[] {
    const speech = this.speech().slice(0, frames);
    const first = speech.indexOf(true);
    const last = speech.lastIndexOf(true);
    const segments: Segment[] = [];
    if (speech.filter(Boolean).length >= 8) {
      const from = Math.max(0, first - MARGIN_FRAMES);
      const to = Math.min(frames, last + MARGIN_FRAMES);
      const sound = this.samples.slice(from * FRAME, to * FRAME);
      segments.push({ sound, start: (this.dropped + from * FRAME) / RATE, speech: speech.slice(from, to) });
    }
    this.samples.copyWithin(0, frames * FRAME, this.length);
    this.length -= frames * FRAME;
    this.dropped += frames * FRAME;
    this.levels = this.levels.slice(frames);
    return segments;
  }
}

function level(frame: Float32Array): number {
  let sum = 0;
  for (const sample of frame) sum += sample * sample;
  return Math.sqrt(sum / frame.length);
}
