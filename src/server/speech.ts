/** The speech worker as the rest of the server sees it: starts when first needed, tells how far it is. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { fetchModel, modelDirectory } from '../speech/model.js';
import type { ModelName } from '../speech/models.js';
import type { TimedWord } from '../speech/engine.js';
import type { Likelihood } from '../speech/language.js';
import type { SpeechState } from '../shared/types.js';

export class Speech {
  state: SpeechState = { state: 'idle' };
  private worker: Worker | undefined;
  private starting: Promise<void> | undefined;
  private readonly waiting = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private lastId = 0;
  private stopped = false;

  constructor(private readonly model: ModelName) {}

  /** Safe to call again: a failed start is tried anew. */
  start(): Promise<void> {
    this.starting ??= this.load().catch(error => {
      this.state = { state: 'failed', message: error.message };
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

  async stop(): Promise<void> {
    this.stopped = true;
    await this.worker?.terminate();
  }

  private async load(): Promise<void> {
    const directory = modelDirectory();
    this.state = { state: 'loading', loaded: 0, total: 0 };
    const model = await fetchModel(this.model, directory, (loaded, total) => {
      this.state = { state: 'loading', loaded, total };
    });
    if (this.stopped) throw new Error('pointsay is stopping');
    const wasmDirectory = new URL('./', import.meta.url).href;
    // More than four threads gained next to nothing, and the person's own dev server needs some too.
    const threads = Math.max(1, Math.min(4, availableParallelism() - 1));
    const worker = new Worker(new URL('./speech-worker.js', import.meta.url), {
      workerData: { directory, model, wasmDirectory, threads },
    });
    this.worker = worker;
    await new Promise<void>((resolve, reject) => {
      worker.on('error', error => {
        reject(error);
        this.fail(error);
      });
      worker.on('message', message => {
        if (message.ready) return resolve();
        if (message.failed) return reject(new Error(message.failed));
        const job = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (!this.waiting.size) worker.unref();
        if (message.error) job?.reject(new Error(message.error));
        else job?.resolve(message.result);
      });
    });
    worker.unref(); // idle, it must not keep the program alive
    this.state = { state: 'ready' };
  }

  private fail(error: Error): void {
    for (const job of this.waiting.values()) job.reject(error);
    this.waiting.clear();
    this.worker = this.starting = undefined;
    this.state = { state: 'failed', message: error.message };
  }

  private async ask(job: { kind: 'words' | 'languages'; sound: Float32Array; [option: string]: unknown }): Promise<any> {
    await this.start();
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker!.ref();
      this.worker!.postMessage({ id, ...job });
    });
  }
}
