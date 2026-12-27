/** Finds the element a person means when the pointer is somewhere: the nearest one with a meaning of its own. */
import { parentOf } from './dom.js';

/** Things to press. What is inside them, such as an icon, is hardly ever what somebody talks about. */
const CONTROL =
  'a[href], button, input, select, textarea, summary, label, [role=button], [role=link], [role=tab], [role=menuitem], ' +
  '[role=checkbox], [role=radio], [role=switch], [role=option], [role=slider], [role=combobox], [contenteditable=""], [contenteditable=true]';

const CONTENT =
  'h1, h2, h3, h4, h5, h6, p, li, dt, dd, blockquote, pre, figcaption, caption, td, th, legend, img, picture, video, ' +
  'audio, canvas, iframe, svg, hr, progress, meter, [role=img], [role=heading]';

const REGION =
  'nav, header, footer, main, section, article, aside, form, fieldset, figure, table, ul, ol, dl, dialog, [role=dialog], ' +
  '[role=navigation], [role=menu], [role=list], [role=region], [role=table], [role=toolbar], [role=tablist]';

const INLINE = new Set(['inline', 'contents', 'ruby']);

/** A picture in a link is a picture, but an icon in a button is the button. */
const ICON_SIZE = 40;

export function meant(hit: Element): Element {
  const control = hit.closest(CONTROL);
  for (let element: Element | undefined = hit; element; element = parentOf(element)) {
    if (element === document.body || element === document.documentElement) break;
    if (element === control) return element;
    if (element instanceof SVGElement && element.localName !== 'svg') continue;
    if (element.matches(CONTENT)) {
      if (!control || !isPartOf(element, control)) return element;
      continue;
    }
    if (element.matches(REGION) || isBox(element) || isTextBlock(element)) {
      if (!control || !isPartOf(element, control)) return element;
    }
  }
  return control ?? document.body;
}

/**
 * Is this just how a control looks inside, rather than something in its own right? A link around a whole card holds
 * several things; a button holds one.
 */
function isPartOf(element: Element, control: Element): boolean {
  if (!control.contains(element)) return false;
  const inner = element.getBoundingClientRect();
  const outer = control.getBoundingClientRect();
  if (inner.width <= ICON_SIZE && inner.height <= ICON_SIZE) return true;
  if (!control.matches('a[href], label, [role=link], [role=option]')) return true;
  return outer.height < 72 || !control.querySelector('img, picture, video, h1, h2, h3, h4, h5, h6, p');
}

/** A box one can see: with a border, a shadow or a background of its own. */
function isBox(element: Element): boolean {
  const style = getComputedStyle(element);
  // Within a sentence only a badge is a thing of its own.
  if (INLINE.has(style.display)) return isVisible(style.backgroundColor) && parseFloat(style.paddingLeft) > 0;
  if (style.boxShadow !== 'none' || style.backgroundImage !== 'none') return true;
  if (parseFloat(style.borderTopWidth) && parseFloat(style.borderLeftWidth) && isVisible(style.borderTopColor)) return true;
  const parent = parentOf(element);
  return isVisible(style.backgroundColor) && (!parent || getComputedStyle(parent).backgroundColor !== style.backgroundColor);
}

const isVisible = (color: string) => color !== 'transparent' && !/^rgba\(.*, 0\)$/.test(color);

/** A div that holds nothing but text, or text in spans, is a paragraph in all but name. */
function isTextBlock(element: Element): boolean {
  if (INLINE.has(getComputedStyle(element).display) && !hasBlockSiblings(element)) return false;
  if (!element.textContent!.trim()) return false;
  const hasOwnText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
  return hasOwnText || [...element.children].every(child => INLINE.has(getComputedStyle(child).display));
}

/** A span between divs, or the small print below a field, stands on its own. One within a sentence does not. */
function hasBlockSiblings(element: Element): boolean {
  const parent = parentOf(element);
  if (!parent) return false;
  if (/flex|grid/.test(getComputedStyle(parent).display)) return true;
  return [...parent.children].some(sibling => sibling !== element && FILLS_LINE.test(getComputedStyle(sibling).display));
}

const FILLS_LINE = /^(block|flex|grid|table|list-item|flow-root)$/;

/** Small enough that staying on it means pointing at it. */
export function isSmall(element: Element): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width * height < innerWidth * innerHeight * 0.12;
}

/** The page itself and what fills most of it. A pointer that rests there rests on nothing. */
export function isBackdrop(element: Element): boolean {
  if (element === document.body || element === document.documentElement) return true;
  const { width, height } = element.getBoundingClientRect();
  return width * height > innerWidth * innerHeight * 0.6;
}
