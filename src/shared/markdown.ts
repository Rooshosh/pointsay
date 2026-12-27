/** The review as an agent reads it. Every line costs the agent something, so what is unknown is left out. */
import type { Mark, Review, Source, Token } from './types.js';

export function toText(tokens: Token[]): string {
  return tokens.map(token => ('word' in token ? token.word : `[${token.mark}]`)).join(' ');
}

export function toMarkdown(review: Review): string {
  const { width, height } = review.viewport;
  const head = `# Spoken review of ${review.url} (${width} × ${height}), ${Math.round(review.seconds)} s`;
  const text = wrap(toText(review.tokens) || '(No words were heard.)', 110);
  const start = new URL(review.url).pathname;
  return [head, text, ...review.marks.map(mark => describe(mark, start))].join('\n\n') + '\n';
}

function describe({ number, target }: Mark, start: string): string {
  const { name, text, selected, source, path, box, style, page } = target;
  const lines = [`[${number}] ${name}${text ? ` ${quote(text)}` : ''}${selected ? `, selected text ${quote(selected)}` : ''}`];
  if (source) lines.push(sourceText(source));
  const place = `at ${box.x},${box.y}, ${box.width} × ${box.height}`;
  lines.push([path, place, style].filter(Boolean).join('   '));
  if (page !== start) lines.push(`on ${page}`);
  return lines.join('\n    ');
}

export function sourceText({ file, line, component }: Source): string {
  const place = file && (line ? `${file}:${line}` : file);
  if (!place) return `in ${component}`;
  return component ? `${place} (${component})` : place;
}

const quote = (text: string) => `"${text.replace(/"/g, "'")}"`;

function wrap(text: string, width: number): string {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (lines[last] && lines[last].length + word.length >= width) lines.push(word);
    else lines[last] += (lines[last] && ' ') + word;
  }
  return lines.join('\n');
}
