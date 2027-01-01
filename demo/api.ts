/**
 * Stands in for src/page/api.ts on the demo page: what the local server does otherwise happens in the page itself.
 * All the rest is the same code.
 */
import { Recording } from '../src/server/recording.js';
import { Reviews } from '../src/server/reviews.js';
import { Sources } from '../src/server/sources.js';
import { toMarkdown } from '../src/shared/markdown.js';
import { Gone, type api as real, type SentGesture, type Status } from '../src/page/api.js';
import type { Gesture, Token } from '../src/shared/types.js';
import type { SoundSource } from '../src/page/sound.js';
import { Speech } from './speech.js';

export { Gone, type SentGesture, type Status };
export const PRIVACY = 'Your voice stays in this browser.';
export const url = (path: string) => new URL(path, document.baseURI).href;

const speech = new Speech();
const reviews = new Reviews();
const sources = new Sources(new URL(location.href), '/');
let recording: Recording | undefined;
/** Kept after the last stop, for the case that it was taken for the wrong language. */
let spoken: Recording | undefined;

function current(id: string): Recording {
  if (recording?.id !== id) throw new Gone('This recording is over');
  return recording;
}

async function finish(ending: Recording) {
  const review = await ending.finish();
  await sources.resolve([...review.marks, ...review.maybe].map(({ target }) => target));
  if (recording === ending) recording = undefined;
  spoken = ending;
  reviews.add(review);
  return review;
}

export const api: typeof real = {
  status: async () => ({ speech: speech.state, recording: recording?.id, waiting: 0 }),
  start: async (input: any) => {
    speech.start().catch(() => {}); // stop() tells
    recording = new Recording(Math.random().toString(36).slice(2, 14), input, speech, input.language);
    return { recording: recording.id };
  },
  stop: async (id: string) => ({ review: await finish(current(id)), waiting: 0 }),
  cancel: async () => void (recording = undefined),
  gestures: async (id: string, gestures: SentGesture[]) => current(id).addGestures(gestures as Gesture[]),
  sound: async (id: string, { take, rate, began }: SoundSource, from: number, samples: Int16Array) => {
    current(id).addSound(take, rate, began, from, samples);
    return [];
  },
  review: async (id: string) => ({ review: reviews.get(id), waiting: 0 }),
  correct: async (id: string, tokens: Token[]) => ({ review: reviews.correct(id, tokens) }),
  language: async (id: string, language: string) => {
    if (spoken?.id !== id) throw new Gone('The sound of this review is gone, so it cannot be heard again');
    spoken.speak(language);
    return { review: await finish(spoken) };
  },
  markdown: async (id: string) => {
    const review = reviews.get(id);
    if (!review) throw new Gone('That review is gone');
    return { markdown: toMarkdown(review) };
  },
  copied: async (id: string) => reviews.copied(id),
  send: async (id: string) => reviews.send(id),
  discard: async (id: string) => reviews.discard(id),
};
