import { parentPort, workerData } from 'node:worker_threads';
import { Engine } from './engine.js';

export interface WorkerSettings {
  directory: string;
  model: string;
  wasmDirectory: string;
  threads: number;
}

export type Job =
  | { id: number; kind: 'words'; sound: Float32Array; language: string }
  | { id: number; kind: 'language'; sound: Float32Array; likely: string[] };

const port = parentPort!;
const { directory, model, wasmDirectory, threads } = workerData as WorkerSettings;
const engine = Engine.load(directory, model, wasmDirectory, threads);
engine.then(
  () => port.postMessage({ ready: true }),
  error => port.postMessage({ failed: String(error?.message ?? error) }),
);

let queue: Promise<unknown> = engine;
port.on('message', (job: Job) => {
  queue = queue.then(async () => {
    try {
      const speech = await engine;
      const result = job.kind === 'words' ? await speech.transcribe(job.sound, job.language) : await speech.language(job.sound, job.likely);
      port.postMessage({ id: job.id, result });
    } catch (error) {
      port.postMessage({ id: job.id, error: String((error as Error)?.message ?? error) });
    }
  });
});
