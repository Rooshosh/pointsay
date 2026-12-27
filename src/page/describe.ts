/** Says which element it is, in the words a developer would search for. Never what somebody typed. */
import type { Target } from '../shared/types.js';
import { readSource } from './frameworks.js';

const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';
const LONGEST_TEXT = 60;
/** Utility classes and generated ones say nothing about what a thing is. */
const TELLS_NOTHING = /[:[\]/!@]|^-|^(css|sc|svelte|astro|jsx|chakra|mantine|emotion|data)-|__[A-Za-z0-9_-]{5,}$|^_|\d{3,}|^(?=.*\d)(?=.*[A-Z])[A-Za-z0-9]{5,}$/;
const UTILITY =
  /^(flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|static|container|truncate|underline|uppercase|lowercase|capitalize|italic|antialiased|transition|rounded|border|shadow|outline|ring|group|peer|grow|shrink|isolate|invisible|visible|sr-only)$|^(m|p|w|h|gap|space|text|font|bg|border|rounded|shadow|flex|grid|col|row|items|justify|self|content|place|leading|tracking|z|top|left|right|bottom|inset|min|max|size|mx|my|mt|mb|ml|mr|ms|me|px|py|pt|pb|pl|pr|ps|pe|opacity|duration|ease|delay|animate|cursor|select|overflow|object|aspect|order|basis|divide|ring|outline|fill|stroke|scale|rotate|translate|origin|transition|whitespace|break|list|decoration|line|from|via|to|backdrop|blur|pointer|resize|snap|scroll|touch|will|align|float|clear|table|underline|inline|grow|shrink)-/;

export interface Described extends Target {
  raw?: ReturnType<typeof readSource>;
}

export function describe(element: Element, selected?: string): Described {
  const rect = element.getBoundingClientRect();
  const path = pathTo(element);
  const page = location.pathname + location.search;
  return {
    key: `${page} ${path}`,
    tag: element.localName,
    classes: [...element.classList],
    name: nameOf(element),
    text: textOf(element),
    selected: selected && shorten(selected, 120),
    path,
    box: {
      x: Math.round(rect.x + scrollX),
      y: Math.round(rect.y + scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    style: styleOf(element),
    page,
    raw: readSource(element),
  };
}

function nameOf(element: Element): string {
  if (element.id && !TELLS_NOTHING.test(element.id)) return `${element.localName}#${element.id}`;
  return element.localName + tellingClasses(element, 2).map(name => `.${name}`).join('');
}

function tellingClasses(element: Element, most: number): string[] {
  return [...element.classList].filter(name => !TELLS_NOTHING.test(name) && !UTILITY.test(name)).slice(0, most);
}

function textOf(element: Element): string | undefined {
  const label = element.getAttribute('aria-label') ?? element.getAttribute('alt') ?? element.getAttribute('placeholder');
  if (label?.trim()) return shorten(label, LONGEST_TEXT);
  if (element.matches(FIELD)) {
    const labels = (element as HTMLInputElement).labels;
    const text = (labels?.[0] && visibleText(labels[0])) || element.getAttribute('name') || undefined;
    return text && shorten(text, LONGEST_TEXT);
  }
  const text = visibleText(element);
  return text ? shorten(text, LONGEST_TEXT) : undefined;
}

/** The text of an element without what is in its fields. */
function visibleText(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
    if (node instanceof Element) return node.matches(`${FIELD}, script, style, noscript, template`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    return NodeFilter.FILTER_ACCEPT;
  });
  let text = '';
  while (text.length < LONGEST_TEXT * 3 && walker.nextNode()) text += ` ${walker.currentNode.textContent}`;
  return text.replace(/\s+/g, ' ').trim();
}

export function shorten(text: string, longest: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= longest ? clean : `${clean.slice(0, longest - 1).trimEnd()}…`;
}

/** A selector that finds this element and no other, and that a person can read. */
export function pathTo(element: Element): string {
  if (element === document.body || element === document.documentElement) return element.localName;
  const root = element.getRootNode() as Document | ShadowRoot;
  const steps: string[] = [];
  for (let current: Element | undefined = element; current && current !== document.documentElement; current = current.parentElement ?? undefined) {
    if (current === document.body && steps.length) break;
    steps.unshift(step(current));
    const path = steps.join(' > ');
    // Three steps say where it is, even if one would be enough to find it.
    if ((steps.length >= 3 || current.id) && isOnly(root, path, element)) return inShadow(root, path);
  }
  const path = steps.join(' > ');
  return inShadow(root, isOnly(root, path, element) ? path : exactPath(element));
}

function inShadow(root: Node, path: string): string {
  return root instanceof ShadowRoot ? `${pathTo(root.host)} >>> ${path}` : path;
}

function step(element: Element): string {
  if (element.id && !TELLS_NOTHING.test(element.id)) return `${element.localName}#${CSS.escape(element.id)}`;
  const name = element.localName + tellingClasses(element, 2).map(one => `.${CSS.escape(one)}`).join('');
  const parent = element.parentElement;
  if (!parent || element.matches('html, body, main')) return name;
  const alike = [...parent.children].filter(sibling => sibling.matches(name));
  return alike.length > 1 ? `${name}:nth-child(${[...parent.children].indexOf(element) + 1})` : name;
}

function exactPath(element: Element): string {
  const steps: string[] = [];
  for (let current: Element | null = element; current && current !== document.body; current = current.parentElement) {
    const parent: Element | null = current.parentElement;
    const place = parent ? `:nth-child(${[...parent.children].indexOf(current) + 1})` : '';
    steps.unshift(current.localName + place);
  }
  return steps.join(' > ');
}

function isOnly(root: Document | ShadowRoot, path: string, element: Element): boolean {
  try {
    const found = root.querySelectorAll(path);
    return found.length === 1 && found[0] === element;
  } catch {
    return false;
  }
}

/** Finds an element again, for example after a page load. */
export function findPath(path: string): Element | undefined {
  let root: Document | ShadowRoot = document;
  let found: Element | null = null;
  for (const part of path.split(' >>> ')) {
    try {
      found = root.querySelector(part);
    } catch {
      return undefined;
    }
    if (found?.shadowRoot) root = found.shadowRoot;
  }
  return found ?? undefined;
}

/** The few properties that most remarks are about. */
function styleOf(element: Element): string {
  const style = getComputedStyle(element);
  const parts: string[] = [];
  if (!element.matches('img, picture, video, canvas, svg, iframe, hr')) {
    parts.push(`font ${style.fontSize}/${style.lineHeight} ${style.fontWeight}`);
  }
  if (style.padding && !/^0px( 0px)*$/.test(style.padding)) parts.push(`padding ${style.padding}`);
  return parts.join(', ');
}

