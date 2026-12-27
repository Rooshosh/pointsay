/** The microphone of one page: opens it, and hands over sound with the moment at which it began. */
import { url } from './api.js';
import { now } from './clock.js';

export class SoundSource {
  /** The best estimate so far of when the first sample was heard. */
  began = Infinity;
  /** How loud it is now, 0 to 1. */
  level = 0;
  /** Has anything been heard at all? */
  heard = false;
  readonly take = Math.random().toString(36).slice(2, 10);
  private pieces: Int16Array[] = [];
  private count = 0;
  private stream: MediaStream | undefined;

  private constructor(private readonly context: AudioContext) {}

  /** Call this straight from the key or button press: Safari starts sound only then. */
  static async open(): Promise<SoundSource> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser gives no microphone to this page.');
    const source = new SoundSource(new AudioContext({ latencyHint: 'interactive' }));
    try {
      await source.connect();
      return source;
    } catch (error) {
      source.close();
      throw error;
    }
  }

  get rate(): number {
    return this.context.sampleRate;
  }

  /** @returns the sound since the last call */
  collect(): Int16Array | undefined {
    const { pieces } = this;
    if (!pieces.length) return undefined;
    this.pieces = [];
    const all = new Int16Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
    let at = 0;
    for (const piece of pieces) {
      all.set(piece, at);
      at += piece.length;
    }
    return all;
  }

  close(): void {
    this.stream?.getTracks().forEach(track => track.stop());
    void this.context.close().catch(() => {});
  }

  private async connect(): Promise<void> {
    const resumed = this.context.resume();
    const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const [stream] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ audio }).catch(error => {
        if (error.name !== 'OverconstrainedError') throw error;
        return navigator.mediaDevices.getUserMedia({ audio: true });
      }),
      this.context.audioWorklet.addModule(url('microphone.js')),
    ]);
    this.stream = stream;
    // After a page load a browser may want a press before there is sound again. With the microphone open, most do not.
    void this.context.resume();
    await Promise.race([resumed, new Promise((_, reject) => setTimeout(() => reject(new Error('No sound without a press')), 1500))]);
    const node = new AudioWorkletNode(this.context, 'pointsay-microphone', { numberOfOutputs: 1 });
    node.port.onmessage = ({ data }) => this.receive(data.samples, data.level);
    // It is silent, but without a way out some browsers do not run it.
    this.context.createMediaStreamSource(stream).connect(node).connect(this.context.destination);
  }

  private receive(samples: Int16Array, level: number): void {
    this.pieces.push(samples);
    this.count += samples.length;
    // Pieces can arrive late but never early.
    this.began = Math.min(this.began, now() - (this.count / this.rate) * 1000);
    this.level = Math.min(1, level * 9);
    if (level > 0.004) this.heard = true;
  }
}
