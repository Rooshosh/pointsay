/** Talks to the local server. */
import type { Review, SpeechState, Token } from '../shared/types.js';
import type { Described } from './describe.js';
import type { GestureKind } from '../shared/types.js';
import type { SoundSource } from './sound.js';

/** Our script knows where it came from, so it works behind the proxy and with a script tag alike. */
const base = new URL('/__pointsay/', (document.currentScript as HTMLScriptElement | null)?.src ?? location.href);

export const url = (path: string) => new URL(path, base).href;

export interface SentGesture {
  kind: GestureKind;
  start: number;
  end: number;
  travel?: number;
  target: Described;
}

/** What was asked for does not exist any more, so asking again will not help. */
export class Gone extends Error {}

// A page may replace fetch, for mocking or logging. Ours should neither show up there nor break by it.
const plainFetch = window.fetch.bind(window);

async function post<T>(path: string, body: BodyInit, keepalive = false): Promise<T> {
  let response: Response;
  const send = (keepalive: boolean) => plainFetch(url(`api/${path}`), { method: 'POST', body, keepalive, credentials: 'omit' });
  try {
    // Refused when too much is on its way already; then it has to do without.
    response = await send(keepalive).catch(error => (keepalive ? send(false) : Promise.reject(error)));
  } catch {
    throw new Error('pointsay is not running any more. Start it again in your terminal');
  }
  const answer = await response.json();
  if (response.status === 410) throw new Gone(answer.error);
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

const ask = <T>(action: string, input: object = {}, keepalive = false) => post<T>(action, JSON.stringify(input), keepalive);

export interface Status {
  speech: SpeechState;
  recording?: string;
  waiting: number;
}

export const api = {
  status: () => ask<Status>('status'),
  start: (input: object) => ask<{ recording: string }>('start', input),
  stop: (recording: string) => ask<{ review: Review; waiting: number }>('stop', { recording }),
  cancel: () => ask('cancel'),
  gestures: (recording: string, gestures: SentGesture[]) => ask('gestures', { recording, gestures }, true),
  sound(recording: string, { take, rate, began }: SoundSource, from: number, samples: Int16Array) {
    const query = new URLSearchParams({ recording, take, rate: String(rate), began: String(began), from: String(from) });
    const body = samples.buffer as ArrayBuffer;
    // Every piece must outlive the page, which may be left at any moment. Browsers allow that for 64 kB at a time.
    return post(`sound?${query}`, body, body.byteLength < 60_000);
  },
  review: (review: string) => ask<{ review?: Review; waiting: number }>('review', { review }),
  correct: (review: string, tokens: Token[]) => ask<{ review?: Review }>('correct', { review, tokens }),
  markdown: (review: string) => ask<{ markdown: string }>('markdown', { review }),
  copied: (review: string) => ask('copied', { review }),
  send: (review: string) => ask('send', { review }),
  discard: (review: string) => ask('discard', { review }),
};
