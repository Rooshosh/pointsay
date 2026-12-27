/** The microphone of one page: opens it, and hands over sound with the moment at which it began. */
import { url } from './api.js';
import { RATE, Resampler } from '../speech/resample.js';
import { now } from './clock.js';

/**
 * How long to wait until sound runs, in milliseconds. Firefox can need 1.6 s when there was sound on another page just
 * before. Without a press some browsers never start, and do not say so.
 */
const AFTER_PRESS = 8000;
const UNASKED = 1500;

export class SoundSource {
  /** The best estimate so far of when the first sample was heard. */
  began = Infinity;
  /** How loud it is now, 0 to 1. */
  level = 0;
  /** Has anything been heard at all? */
  heard = false;
  readonly take = Math.random().toString(36).slice(2, 10);
  /** What speech recognition works with. Sent so, a second is 32 kB, and what is left at a page load gets out in time. */
  readonly rate = RATE;
  private pieces: Int16Array[] = [];
  /** Samples heard at the rate of the microphone, and samples made of them. */
  private heardCount = 0;
  private count = 0;
  private readonly resampler: Resampler;

  private constructor(
    private readonly context: AudioContext,
    private readonly stream: MediaStream,
  ) {
    this.resampler = new Resampler(context.sampleRate);
  }

  /** Call this straight from the key or button press: Safari starts sound only then. */
  static open(): Promise<SoundSource> {
    // The press counts for what is made at once, not for what is made after the question about the microphone.
    const context = new AudioContext();
    void context.resume();
    return SoundSource.connect(context, AFTER_PRESS);
  }

  /** After a page load there was no press. Browsers then allow sound to a page whose microphone is open already. */
  static async reopen(): Promise<SoundSource> {
    const stream = await openMicrophone();
    // Only Firefox can tell beforehand. The others are given a moment to try.
    const { getAutoplayPolicy } = navigator as { getAutoplayPolicy?(type: string): string };
    const policy = getAutoplayPolicy?.call(navigator, 'audiocontext');
    if (policy === 'disallowed') {
      stream.getTracks().forEach(track => track.stop());
      throw new Error('No sound without a press');
    }
    return SoundSource.connect(new AudioContext(), policy ? AFTER_PRESS : UNASKED, stream);
  }

  private static async connect(context: AudioContext, patience: number, opened?: MediaStream): Promise<SoundSource> {
    let stream = opened;
    try {
      [stream] = await Promise.all([opened ?? openMicrophone(), context.audioWorklet.addModule(url('microphone.js'))]);
      const source = new SoundSource(context, stream);
      const node = new AudioWorkletNode(context, 'pointsay-microphone', { numberOfOutputs: 1 });
      node.port.onmessage = ({ data }) => source.receive(data.samples, data.level);
      // It is silent, but without a way out some browsers do not run it.
      context.createMediaStreamSource(stream).connect(node).connect(context.destination);
      await Promise.race([context.resume(), new Promise((_, reject) => setTimeout(() => reject(new Error('The browser did not start the sound. Try again')), patience))]);
      return source;
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      void context.close().catch(() => {});
      throw error;
    }
  }

  /** Up to when everything was heard, in milliseconds since 1970. On a busy computer that lies behind by half a second. */
  get heardUntil(): number {
    return this.began + (this.heardCount / this.context.sampleRate) * 1000;
  }

  /** @returns the sound since the last call, and the number of its first sample */
  collect(): { from: number; samples: Int16Array } | undefined {
    const { pieces } = this;
    if (!pieces.length) return undefined;
    this.pieces = [];
    const all = new Int16Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
    let at = 0;
    for (const piece of pieces) {
      all.set(piece, at);
      at += piece.length;
    }
    return { from: this.count - all.length, samples: all };
  }

  close(): void {
    this.stream.getTracks().forEach(track => track.stop());
    void this.context.close().catch(() => {});
  }

  private receive(samples: Int16Array, level: number): void {
    this.heardCount += samples.length;
    const sound = Int16Array.from(this.resampler.push(Float32Array.from(samples)), limit);
    this.pieces.push(sound);
    this.count += sound.length;
    // Pieces can arrive late but never early.
    this.began = Math.min(this.began, now() - (this.heardCount / this.context.sampleRate) * 1000);
    this.level = Math.min(1, level * 9);
    if (level > 0.004) this.heard = true;
  }
}

const limit = (sample: number) => Math.max(-32768, Math.min(32767, Math.round(sample)));

async function openMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser gives no microphone to this page.');
  const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  return navigator.mediaDevices.getUserMedia({ audio }).catch(error => {
    if (error.name !== 'OverconstrainedError') throw error;
    return navigator.mediaDevices.getUserMedia({ audio: true });
  });
}
