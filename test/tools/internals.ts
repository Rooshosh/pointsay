/** What unit tests look at from the inside. Built into .test-build, never shipped. */
export { allowInPolicy, allowMicrophone, requestHeaders, responseHeaders } from '../../src/server/headers.js';
export { findPlace, Injector } from '../../src/server/inject.js';
export { dropInvented, findUnheard, Recording } from '../../src/server/recording.js';
export { Reviews } from '../../src/server/reviews.js';
export { SourceMap } from '../../src/server/source-map.js';
export { findInTemplate, Sources } from '../../src/server/sources.js';
export { placeMarks } from '../../src/shared/marks.js';
export { toMarkdown } from '../../src/shared/markdown.js';
export { RestFinder } from '../../src/shared/rests.js';
export { LanguageFinder } from '../../src/speech/language.js';
export { Resampler } from '../../src/speech/resample.js';
export { Segmenter } from '../../src/speech/segments.js';
export { readStack } from '../../src/page/frameworks.js';
export { whisperCode } from '../../src/page/language.js';
export { sourceText } from '../../src/shared/markdown.js';
