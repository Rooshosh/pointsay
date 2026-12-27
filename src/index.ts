/** For tests and for tools that want pointsay inside them. The command is the way most people use it. */
export { placeMarks, TUNING, type Tuning } from './shared/marks.js';
export { sourceText, toMarkdown, toText } from './shared/markdown.js';
export { RestFinder } from './shared/rests.js';
export { announce } from './server/registry.js';
export { PointsayServer, type Settings } from './server/server.js';
export type * from './shared/types.js';
export { Recording } from './server/recording.js';
export { Speech } from './server/speech.js';
