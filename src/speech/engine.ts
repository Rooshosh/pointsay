/**
 * Whisper, in a worker thread of the local server.
 *
 * Measured before choosing: 47 s of speech took 11 s here and 19 s in a browser tab without a graphics card, because a
 * page has to be cross-origin isolated before WebAssembly may use more than one thread there.
 */
import { env, AutomaticSpeechRecognitionPipeline, pipeline, Tensor } from '@huggingface/transformers';
import * as ort from 'onnxruntime-web';
import type { Likelihood } from './language.js';

export interface TimedWord {
  text: string;
  /** Seconds from the start of the sound. */
  start: number;
  end: number;
}

export class Engine {
  private constructor(private readonly pipe: AutomaticSpeechRecognitionPipeline) {}

  static async load(directory: string, model: string, wasmDirectory: string, threads: number): Promise<Engine> {
    env.allowRemoteModels = false;
    env.localModelPath = directory;
    ort.env.wasm.numThreads = threads;
    ort.env.wasm.wasmPaths = wasmDirectory;
    const pipe = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'cpu' });
    return new Engine(pipe as AutomaticSpeechRecognitionPipeline);
  }

  /** At most 30 s of 16 kHz sound. */
  async transcribe(sound: Float32Array, language: string): Promise<TimedWord[]> {
    const options = { return_timestamps: 'word', language, task: 'transcribe' } as const;
    const output = (await this.pipe(sound, options)) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
    const words: TimedWord[] = [];
    for (const { text, timestamp } of output.chunks ?? []) {
      const start = timestamp[0];
      const end = timestamp[1] ?? start + 0.3;
      const last = words.at(-1);
      // Without a space in front, it belongs to the word before it.
      if (last && !/^\s/.test(text)) {
        last.text += text;
        last.end = end;
      } else if (text.trim()) {
        words.push({ text: text.trim(), start, end });
      }
    }
    return words;
  }

  /**
   * How likely each language is. transformers.js assumes English when it is not told, so ask the model itself: its first
   * guess after the start token is a language.
   */
  async languages(sound: Float32Array): Promise<Likelihood> {
    const { model, processor } = this.pipe as any;
    const ids: Record<string, number> = model.generation_config.lang_to_id;
    const { input_features } = await processor(sound);
    const start = BigInt(model.generation_config.decoder_start_token_id);
    const { logits } = await model({ input_features, decoder_input_ids: new Tensor('int64', [start], [1, 1]) });
    const scores = Object.entries(ids).map(([token, id]): [string, number] => [token.slice(2, -2), logits.data[id]]);
    const highest = Math.max(...scores.map(([, score]) => score));
    const all = highest + Math.log(scores.reduce((sum, [, score]) => sum + Math.exp(score - highest), 0));
    return Object.fromEntries(scores.map(([code, score]) => [code, score - all]));
  }
}
