/** What the page, the server and the agent's side say to each other. */

/** One word, in milliseconds since 1970 so that it can be compared with the pointer. */
export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What is known about an element. Anything unknown is left out. */
export interface Target {
  /** The same element keeps the same key for a whole recording. */
  key: string;
  tag: string;
  /** Only for finding the source; not kept in a review. */
  classes?: string[];
  /** Short name such as `button.order`. */
  name: string;
  /** Visible text, never what somebody typed. */
  text?: string;
  /** Text the person selected inside it. */
  selected?: string;
  path: string;
  /** In page coordinates. */
  box: Box;
  style?: string;
  source?: Source;
  page: string;
}

/** Safari sometimes tells only the component. */
export interface Source {
  file?: string;
  line?: number;
  component?: string;
  /** Where that component is used, nearest first. */
  used?: Source[];
}

/** Where a position in served code must first be looked up in its source map. */
export interface RawSource {
  /** A file as the framework gave it. */
  file?: string;
  line?: number;
  column?: number;
  component?: string;
  /** In Vue, where only the file is known: the component whose tag it is. */
  tag?: string;
  /** Stack frames, innermost first. */
  frames?: Frame[];
  /** The app uses this component in one place only, so nobody needs to be told where. */
  once?: boolean;
  /** The same for the component it stands in, then for the one around that, and so on. */
  used?: RawSource[];
}

export interface Frame {
  url: string;
  /** The function, where the browser says it. */
  name?: string;
  line: number;
  column: number;
}

/** All but a rest are done on purpose. */
export type GestureKind = 'rest' | 'click' | 'selection';

/** The pointer did something on an element. */
export interface Gesture {
  kind: GestureKind;
  start: number;
  end: number;
  target: Target;
  /** For a rest: how far away the pointer was shortly before, in pixels. */
  travel?: number;
}

export interface Mark {
  number: number;
  target: Target;
}

/** The pointer rested here while these words were said, which may mean nothing. */
export interface Maybe {
  said: string;
  target: Target;
}

/** A piece of the text: a word, or the number of a mark. */
export type Token = { word: string } | { mark: number };

export interface Review {
  id: string;
  url: string;
  viewport: { width: number; height: number };
  seconds: number;
  language: string;
  tokens: Token[];
  marks: Mark[];
  maybe: Maybe[];
}

export type SpeechState =
  | { state: 'idle' }
  | { state: 'loading'; loaded: number; total: number }
  | { state: 'ready' }
  | { state: 'failed'; message: string };
