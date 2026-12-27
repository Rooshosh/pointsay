/** Reads the traces that frameworks leave in development builds. What is not there stays unknown. */
import type { Frame, RawSource } from '../shared/types.js';

export function readSource(element: Element): RawSource | undefined {
  try {
    return fromAttributes(element) ?? fromSvelte(element) ?? fromReact(element) ?? fromVue(element);
  } catch {
    return undefined; // private fields of a framework may change at any time
  }
}

const ASTRO_FILE = 'data-astro-source-file';
const ASTRO_PLACE = 'data-astro-source-loc';
const removed = new WeakMap<Element, { [attribute: string]: string }>();

/** Astro writes the place into the page, and its toolbar takes it out again. Call this before the page is there. */
export function rememberAttributes(): void {
  const observer = new MutationObserver(changes => {
    for (const { target, attributeName, oldValue } of changes) {
      if (!oldValue) continue;
      const known = removed.get(target as Element) ?? {};
      removed.set(target as Element, { [attributeName!]: oldValue, ...known });
    }
  });
  observer.observe(document, { subtree: true, attributeFilter: [ASTRO_FILE, ASTRO_PLACE], attributeOldValue: true });
}

function fromAttributes(element: Element): RawSource | undefined {
  const read = (name: string) => element.getAttribute(name) ?? removed.get(element)?.[name];
  const file = read(ASTRO_FILE);
  return file ? { file, line: Number(read(ASTRO_PLACE)?.split(':')[0]) || undefined } : undefined;
}

function fromSvelte(element: any): RawSource | undefined {
  const place = element.__svelte_meta?.loc;
  // Svelte 4 counts lines from 0, Svelte 5 from 1.
  return place?.file && { file: place.file, line: 'char' in place ? place.line + 1 : place.line };
}

function fromVue(element: any): RawSource | undefined {
  // What stands in a slot belongs to the component that wrote it, not to the one that shows it.
  const component = (element.__vnode?.ctx ?? element.__vueParentComponent)?.type;
  return component?.__file && { file: component.__file, component: component.name ?? component.__name };
}

function fromReact(element: any): RawSource | undefined {
  const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
  const fiber = key && element[key];
  if (!fiber) return undefined;
  const component = componentName(fiber._debugOwner);
  const source = fiber._debugSource; // React 18 and before
  if (source) return { file: source.fileName, line: source.lineNumber, column: source.columnNumber, component };
  const frames = readStack(fiber._debugStack?.stack); // React 19
  return frames.length || component ? { frames, component } : undefined;
}

function componentName(owner: any): string | undefined {
  const type = owner?.type?.render ?? owner?.type?.type ?? owner?.type;
  return type?.displayName ?? type?.name ?? owner?.name ?? undefined;
}

/** Stack lines as Chromium writes them, `at App (http://…:12:5)`, and as Firefox and WebKit do, `App@http://…:12:5`. */
export function readStack(stack: unknown): Frame[] {
  if (typeof stack !== 'string') return [];
  const frames: Frame[] = [];
  for (const text of stack.split('\n')) {
    // From here on it is React that called the component.
    if (/react[_-]stack[_-]bottom[_-]frame/.test(text)) break;
    const found = /(?:\(|@|at )((?:async )?[a-z-]+:\/\/.*?):(\d+):(\d+)\)?$/.exec(text.trim());
    if (found) frames.push({ url: found[1], line: Number(found[2]), column: Number(found[3]) });
  }
  return frames.slice(0, 8);
}
