/** Milliseconds since 1970 that never jump, comparable with event times and over page loads. */
export const now = () => performance.timeOrigin + performance.now();

const LATEST = 1000;

/** When an event happened. WebKit on a Mac has events that count from 2001, so what cannot be true is not believed. */
export function timeOf(event: Event): number {
  const age = performance.now() - event.timeStamp;
  return age >= 0 && age < LATEST ? now() - age : now();
}
