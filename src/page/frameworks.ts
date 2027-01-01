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
/** Component libraries wrap their parts many times before somebody's own code is reached. */
const HIGHEST = 16;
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
  if (!place?.file) return undefined;
  const used: RawSource[] = [];
  for (let around = element.__svelte_meta.parent, last = place.file; around && used.length < HIGHEST; around = around.parent) {
    // A tag in the same file is only what it stands inside there.
    if (around.type !== 'component' || !around.file || around.file === last) continue;
    last = around.file;
    used.push({ file: last, line: around.line });
  }
  // Svelte 4 counts lines from 0, Svelte 5 from 1.
  return { file: place.file, line: 'char' in place ? place.line + 1 : place.line, used };
}

function fromVue(element: any): RawSource | undefined {
  // What stands in a slot belongs to the component that wrote it, not to the one that shows it.
  const places: RawSource[] = [];
  let around = element.__vnode?.ctx ?? element.__vueParentComponent;
  for (let tag: string | undefined; around && places.length < HIGHEST; around = around.vnode?.ctx) {
    const component = around.type;
    const name = component?.name ?? component?.__name;
    places.push({ file: component?.__file, component: name, tag });
    tag = name;
  }
  return places.length ? { ...places[0], used: places.slice(1) } : undefined;
}

function fromReact(element: any): RawSource | undefined {
  const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
  const fiber = key && element[key];
  if (!fiber) return undefined;
  const used: RawSource[] = [];
  // What nobody owns is the app itself. That it is used in main.tsx helps nobody.
  for (let around = ownerOf(fiber); ownerOf(around) && used.length < HIGHEST; around = ownerOf(around)) {
    used.push({ ...placeOf(around), once: !ownerOf(ownerOf(around)) && isAlone(around) });
  }
  const place = placeOf(fiber);
  return place.file || place.frames?.length || place.component ? { ...place, used } : undefined;
}

/** What ran on the server is no fiber but a short description with the same things in it. */
const ownerOf = (fiber: any) => fiber?._debugOwner ?? fiber?.owner;

/** Whether the page shows this component once. What ran on the server cannot be counted. */
function isAlone(fiber: any): boolean {
  if (!fiber.type) return false;
  let root = fiber;
  while (root.return) root = root.return;
  let found = 0;
  for (let at = root; at; ) {
    if (at.type === fiber.type && ++found > 1) return false;
    if (at.child) at = at.child;
    else {
      while (at && !at.sibling) at = at.return;
      at = at?.sibling;
    }
  }
  return true;
}

/** Where the tag was written that became this fiber. */
function placeOf(fiber: any): RawSource {
  const component = componentName(ownerOf(fiber));
  const source = fiber._debugSource; // React 18 and before
  if (source) return { file: source.fileName, line: source.lineNumber, column: source.columnNumber, component };
  return { frames: readStack((fiber._debugStack ?? fiber.debugStack)?.stack), component }; // React 19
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
    if (!found) continue;
    const name = /^(?:at )?(?:async )?(?:Object\.)?([A-Z]\w*)(?: \(|@)/.exec(text.trim())?.[1];
    frames.push({ url: found[1], ...(name && { name }), line: Number(found[2]), column: Number(found[3]) });
  }
  return frames.slice(0, 8);
}
