/** Adds one tag to an HTML page as it streams by, as early as possible and without waiting for the rest. */
import { Transform, type TransformCallback } from 'node:stream';

/** Everything that may stand before the head: byte order mark, spaces, comments, doctype and the html tag. */
const PROLOGUE = /^(?:\xef\xbb\xbf|\s+|<!--[\s\S]*?-->|<!doctype[^>]*>|<html(?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?>)/i;
const HEAD = /^<head(?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?>/i;
/** What still could become one of the above when more arrives. */
const UNFINISHED = /^(?:$|\xef\xbb?$|<!--(?![\s\S]*-->)|<!?[a-z-]*$|<(?:!doctype|html|head)\s[^>]*$)/i;
/** No page has this much before its head. */
const LIMIT = 64 * 1024;

/** @returns the place for the tag, or nothing while that is not yet certain */
export function findPlace(html: string): number | undefined {
  let place = 0;
  for (let found = PROLOGUE.exec(html); found; found = PROLOGUE.exec(html.slice(place))) place += found[0].length;
  const rest = html.slice(place);
  const head = HEAD.exec(rest);
  if (head) return place + head[0].length;
  return UNFINISHED.test(rest) && html.length < LIMIT ? undefined : place;
}

export class Injector extends Transform {
  private waiting: string | undefined = '';

  constructor(private readonly tag: string) {
    super();
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
    if (this.waiting === undefined) return done(null, chunk);
    // latin1 keeps every byte as it is, whatever the page's encoding.
    this.waiting += chunk.toString('latin1');
    const place = findPlace(this.waiting);
    if (place !== undefined) this.release(place);
    done();
  }

  override _flush(done: TransformCallback): void {
    if (this.waiting) this.release(findPlace(this.waiting) ?? this.waiting.length);
    done();
  }

  private release(place: number): void {
    const html = this.waiting!;
    this.waiting = undefined;
    this.push(Buffer.from(html.slice(0, place) + this.tag + html.slice(place), 'latin1'));
  }
}
