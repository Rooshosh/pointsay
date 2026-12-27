/** Runs on the browser's audio thread and passes the sound on in pieces of about 50 ms. */
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

class Microphone extends AudioWorkletProcessor {
  private readonly size = Math.round(sampleRate / 20 / 128) * 128;
  private buffer = new Int16Array(this.size);
  private filled = 0;
  private sum = 0;

  process([input]: Float32Array[][]): boolean {
    const samples = input?.[0];
    for (let i = 0; i < 128; i++) {
      const sample = Math.max(-1, Math.min(1, samples?.[i] ?? 0));
      this.sum += sample * sample;
      this.buffer[this.filled++] = sample * 32767;
    }
    if (this.filled === this.size) {
      this.port.postMessage({ samples: this.buffer, level: Math.sqrt(this.sum / this.size) }, [this.buffer.buffer]);
      this.buffer = new Int16Array(this.size);
      this.filled = this.sum = 0;
    }
    return true;
  }
}

registerProcessor('pointsay-microphone', Microphone);
