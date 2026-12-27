/**
 * Whisper, in a worker thread of the local server.
 *
 * Measured before choosing: 47 s of speech took 11 s here and 19 s in a browser tab without a graphics card, because a
 * page has to be cross-origin isolated before WebAssembly may use more than one thread there.
 */
import { env, AutomaticSpeechRecognitionPipeline, pipeline, Tensor } from '@huggingface/transformers';
import * as ort from 'onnxruntime-web';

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
   * The language spoken. transformers.js assumes English when it is not told, so ask the model itself: its first guess
   * after the start token is a language.
   *
   * @param likely languages the browser asks for; a small model mistakes Norwegian for its neighbours without this
   */
  async language(sound: Float32Array, likely: string[]): Promise<string> {
    const { model, processor } = this.pipe as any;
    const ids: Record<string, number> = model.generation_config.lang_to_id;
    const { input_features } = await processor(sound);
    const start = BigInt(model.generation_config.decoder_start_token_id);
    const { logits } = await model({ input_features, decoder_input_ids: new Tensor('int64', [start], [1, 1]) });
    const scores = logits.data as Float32Array;
    let best = 'en';
    let bestScore = -Infinity;
    for (const [token, id] of Object.entries(ids)) {
      const code = token.slice(2, -2);
      const score = scores[id] + (likely.includes(code) ? 2 : 0);
      if (score > bestScore) [best, bestScore] = [code, score];
    }
    return best;
  }
}
