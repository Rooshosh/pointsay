/** Whisper in a worker of the page, with the same model as the real thing. The browser keeps the model for the next visit. */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import * as ort from 'onnxruntime-web';
import { Engine } from '../src/speech/engine.js';
import { MODELS } from '../src/speech/models.js';
import type { Job } from '../src/speech/worker.js';

const port = self as unknown as { postMessage(message: object): void; onmessage: (event: MessageEvent<Job>) => void };
const { repository, revision, files } = MODELS.base;

async function load(): Promise<Engine> {
  env.allowLocalModels = false;
  // Transformers.js sets an address of its own for WebAssembly, and it has to come from here.
  ort.env.wasm.wasmPaths = new URL('./', self.location.href).href;
  const progress_callback = (info: any) => {
    if (info.status === 'progress' && files.some(({ path }) => path === info.file)) port.postMessage({ file: info.file, loaded: info.loaded });
  };
  const pipe = await pipeline('automatic-speech-recognition', repository, { revision, dtype: 'q8', device: 'wasm', progress_callback });
  return new Engine(pipe as AutomaticSpeechRecognitionPipeline);
}

const engine = load();
engine.then(
  () => port.postMessage({ ready: true }),
  error => port.postMessage({ failed: `The speech model could not be fetched (${error?.message ?? error})` }),
);

let queue: Promise<unknown> = engine.catch(() => {});
port.onmessage = ({ data: job }) => {
  queue = queue.then(async () => {
    try {
      const speech = await engine;
      const result = job.kind === 'words' ? await speech.transcribe(job.sound, job.language) : await speech.languages(job.sound);
      port.postMessage({ id: job.id, result });
    } catch (error) {
      port.postMessage({ id: job.id, error: String((error as Error)?.message ?? error) });
    }
  });
};
