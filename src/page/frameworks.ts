/** Reads the traces that frameworks leave in development builds. What is not there stays unknown. */
import type { Frame, RawSource } from '../shared/types.js';

export function readSource(element: Element): RawSource | undefined {
  try {
    return fromAttributes(element) ?? fromSvelte(element) ?? fromReact(element) ?? fromVue(element);
  } catch {
    return undefined; // private fields of a framework may change at any time
  }
}

/** Astro writes the place into the page. */
function fromAttributes(element: Element): RawSource | undefined {
  const file = element.getAttribute('data-astro-source-file');
  if (!file) return undefined;
  const line = Number(element.getAttribute('data-astro-source-loc')?.split(':')[0]);
  return { file, line: line || undefined };
}

function fromSvelte(element: any): RawSource | undefined {
  const place = element.__svelte_meta?.loc;
  // Svelte 4 counts lines from 0, Svelte 5 from 1.
  return place?.file && { file: place.file, line: 'char' in place ? place.line + 1 : place.line };
}

function fromVue(element: any): RawSource | undefined {
  const component = element.__vueParentComponent?.type;
  return component?.__file && { file: component.__file, component: component.name ?? component.__name };
}

function fromReact(element: any): RawSource | undefined {
  const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
  const fiber = key && element[key];
  if (!fiber) return undefined;
  const component = componentName(fiber._debugOwner);
  const source = fiber._debugSource; // React 18 and before
  if (source) return { file: source.fileName, line: source.lineNumber, component };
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
    const found = /(?:\(|@|at )((?:async )?[a-z-]+:\/\/.*?):(\d+):(\d+)\)?$/.exec(text.trim());
    if (found) frames.push({ url: found[1], line: Number(found[2]), column: Number(found[3]) });
  }
  return frames.slice(0, 8);
}
