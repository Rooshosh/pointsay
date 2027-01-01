/** The speech worker of the demo page. Starts at the first recording, so that nobody downloads the model just by looking. */
import type { TimedWord } from '../src/speech/engine.js';
import type { Likelihood } from '../src/speech/language.js';
import { MODELS } from '../src/speech/models.js';
import type { SpeechState } from '../src/shared/types.js';

export class Speech {
  state: SpeechState = { state: 'idle' };
  private worker: Worker | undefined;
  private starting: Promise<void> | undefined;
  private readonly waiting = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private lastId = 0;

  /** Safe to call again: a failed start is tried anew. */
  start(): Promise<void> {
    this.starting ??= this.load().catch(error => {
      this.state = { state: 'failed', message: error.message };
      this.worker?.terminate();
      this.starting = undefined;
      throw error;
    });
    return this.starting;
  }

  words(sound: Float32Array, language: string): Promise<TimedWord[]> {
    return this.ask({ kind: 'words', sound, language });
  }

  languages(sound: Float32Array): Promise<Likelihood> {
    return this.ask({ kind: 'languages', sound });
  }

  private load(): Promise<void> {
    const total = MODELS.base.files.reduce((sum, file) => sum + file.size, 0);
    const loaded = new Map<string, number>();
    this.state = { state: 'loading', loaded: 0, total };
    const worker = new Worker(new URL('speech-worker.js', document.baseURI), { type: 'module' });
    this.worker = worker;
    return new Promise((resolve, reject) => {
      worker.onerror = event => {
        const error = new Error(event.message || 'The speech recognition did not start');
        reject(error);
        for (const job of this.waiting.values()) job.reject(error);
        this.waiting.clear();
      };
      worker.onmessage = ({ data }) => {
        if (data.file) {
          loaded.set(data.file, data.loaded);
          this.state = { state: 'loading', loaded: Math.min(total, [...loaded.values()].reduce((sum, size) => sum + size, 0)), total };
        } else if (data.ready) {
          this.state = { state: 'ready' };
          resolve();
        } else if (data.failed) reject(new Error(data.failed));
        else {
          const job = this.waiting.get(data.id);
          this.waiting.delete(data.id);
          if (data.error) job?.reject(new Error(data.error));
          else job?.resolve(data.result);
        }
      };
    });
  }

  private async ask(job: object): Promise<any> {
    await this.start();
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, ...job });
    });
  }
}
