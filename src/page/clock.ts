/** Milliseconds since 1970 that never jump, comparable with event times and over page loads. */
export const now = () => performance.timeOrigin + performance.now();
export const timeOf = (event: Event) => performance.timeOrigin + event.timeStamp;
