/**
 * Turns what a framework left in the page into a file and a line an agent can open. React 19 only says where in the
 * served code an element was made, so that place is looked up in the source map that the dev server sends along.
 */
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Frame, RawSource, Source, Target } from '../shared/types.js';
import { fetchText, readMap, type SourceMap } from './source-map.js';

/** Code of the framework itself and of packages is not where anybody wants to look. */
const NOT_THEIRS = /(^|\/)node_modules\/|\/@vite\/|\/@react-refresh|^node:|\(rsc\)\/\.\/node_modules|<anonymous>/;

/** Button in Card in Services: more would only be reading for the agent. */
const MOST_USED = 2;

export class Sources {
  private readonly maps = new Map<string, Promise<SourceMap | undefined>>();

  constructor(
    private readonly target: URL,
    private readonly folder: string,
  ) {}

  /** Replaces the traces in each target by a source, where one is found. */
  async resolve(targets: (Target & { raw?: RawSource })[]): Promise<void> {
    this.maps.clear(); // the code may have changed since the last review
    await Promise.all(
      targets.map(async target => {
        const { raw } = target;
        delete target.raw;
        const source = raw && (await this.find(raw, target).catch(() => undefined));
        if (source) target.source = source;
        delete target.classes;
      }),
    );
  }

  /**
   * The nearest place in somebody's own code, and where it is used. A part from a package was made in the package, which
   * nobody wants to open, so there it begins where the part is used. What is merely unknown is said to be unknown.
   */
  private async find({ used = [], ...inside }: RawSource, target: Target): Promise<Source | undefined> {
    const raws = [inside, ...used];
    const names = raws.map(({ component }) => component);
    const places = await Promise.all(raws.map((raw, i) => this.place(raw, i ? { tag: raw.tag ?? '' } : target, names).catch(() => undefined)));
    let at = places.findIndex(place => place !== 'package');
    const source = places[at] as Source | undefined;
    if (!source) return inside.component ? { component: inside.component } : undefined;
    // What one component wrote and another one shows, such as a link in <Button asChild>, is used where its writer is.
    while (at < raws.length && raws[at].component !== source.component) at++;
    const around: Source[] = [];
    for (const [i, place] of places.entries()) {
      if (i <= at || raws[i].once) continue;
      if (typeof place !== 'object' || !place.file || around.length === MOST_USED) continue;
      if (![source, ...around].some(({ file, line }) => file === place.file && line === place.line)) around.push(place);
    }
    return { ...source, ...(around.length && { used: around }) };
  }

  private async place({ file, line, column, component, frames = [] }: RawSource, target: Pick<Target, 'tag' | 'classes'>, names: (string | undefined)[] = []): Promise<Source | 'package' | undefined> {
    if (file && NOT_THEIRS.test(file)) return 'package';
    if (file?.endsWith('.vue')) return this.source(this.shorten(file), await findInTemplate(file, target), component);
    if (file) return this.source(this.shorten(file), (line && column && (await this.correct(file, line, column))) || line, component);
    let inPackage = false;
    for (const [i, frame] of frames.entries()) {
      const place = NOT_THEIRS.test(frame.url) ? undefined : await this.look(frame);
      if (place && !NOT_THEIRS.test(place.file)) return this.source(place.file, place.line, frame.name && names.includes(frame.name) ? frame.name : component);
      // The first is React, which makes the element. Safari often leaves out who asked for it, and then nothing is known.
      inPackage ||= i > 0 && (!!place || /node_modules/.test(frame.url));
    }
    return inPackage ? 'package' : component ? { component } : undefined;
  }

  /**
   * React 18 under Vite counts lines after another plugin has put some in front. The served code holds the same wrong
   * numbers, and its source map knows where they came from.
   */
  private async correct(file: string, line: number, column: number): Promise<number | undefined> {
    const url = new URL(encodeURI(`/${this.shorten(file)}`), this.target);
    const code = await fetchText(url).catch(() => undefined);
    const written = code && new RegExp(`lineNumber: ${line},\\s*columnNumber: ${column}\\b`).exec(code);
    if (!written) return undefined;
    const before = code.slice(0, written.index).split('\n');
    const map = await readMap(url);
    return map?.find(before.length, before.at(-1)!.length + 1)?.line;
  }

  private source(file: string, line?: number, component?: string): Source {
    return { file, ...(line && { line }), ...(component && { component }) };
  }

  private async look(frame: Frame): Promise<{ file: string; line: number } | undefined> {
    const url = this.addressOf(frame.url);
    if (!url) return undefined;
    if (!this.maps.has(url.href)) this.maps.set(url.href, readMap(url));
    const map = await this.maps.get(url.href);
    const place = map?.find(frame.line, frame.column);
    return place && { file: this.shorten(place.file), line: place.line };
  }

  /** Only the person's own dev server is ever asked, and only files in their own project are read. */
  private addressOf(text: string): URL | undefined {
    // Next.js marks what ran on the server and adds a number to tell copies apart.
    const server = /^(?:about|rsc):\/\/React\/[^/]+\/(.*?)(?:\?\d+)?$/.exec(text)?.[1];
    const address = server ?? text;
    if (address.startsWith('webpack-internal:')) return new URL(`/__nextjs_source-map?filename=${encodeURIComponent(address)}`, this.target);
    if (!URL.canParse(address)) return undefined;
    const url = new URL(address);
    if (server && url.protocol === 'file:') return isInside(this.folder, fileURLToPath(url)) ? url : undefined;
    if (!/^https?:$/.test(url.protocol)) return undefined;
    return new URL(url.pathname + url.search, this.target);
  }

  /** The path as seen from the project, which is how an agent opens it. */
  private shorten(file: string): string {
    const path = (file.startsWith('file:') ? fileURLToPath(file) : file)
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/^webpack(?:-internal)?:\/\/(?:_N_E)?\/?(?:\([^)]*\)\/)?/, '')
      .replace(/^turbopack:\/\/\/(?:\[project\]\/)?/, '')
      .replace(/^\/@fs(?=\/)/, '')
      .replace(/[?#].*$/, '')
      .replace(/^\.\//, '');
    if (isAbsolute(path)) {
      for (const folder of [this.folder, real(this.folder)]) if (isInside(folder, path)) return relative(folder, path);
      if (existsSync(path)) return path;
    }
    // Build tools name files from a root of their own, which may lie above the project.
    const loose = path.replace(/^\//, '');
    for (let root = this.folder; ; root = dirname(root)) {
      if (existsSync(join(root, loose))) return relative(this.folder, join(root, loose));
      if (root === dirname(root)) return loose;
    }
  }
}

function isInside(folder: string, path: string): boolean {
  const way = relative(folder, path);
  return !way.startsWith('..') && !isAbsolute(way);
}

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/**
 * Vue tells the file but not the line. The element must come from one of the tags of its kind in that file, so when only
 * one of them can be it, that is the line. Otherwise it stays unknown.
 */
export async function findInTemplate(file: string, { tag, classes }: Pick<Target, 'tag' | 'classes'>): Promise<number | undefined> {
  const code = await readFile(file, 'utf8').catch(() => '');
  const begin = code.search(/^<template[\s>]/m);
  const end = code.lastIndexOf('</template>');
  if (begin < 0) return undefined;
  const found = [];
  for (const match of code.matchAll(new RegExp(`<${tag}(?=[\\s/>])((?:"[^"]*"|'[^']*'|[^>"'])*)>`, 'g'))) {
    if (match.index < begin || match.index > end) continue;
    const written = /(?:^|\s)class="([^"]*)"/.exec(match[1])?.[1].split(/\s+/).filter(Boolean) ?? [];
    if (!classes || written.every(name => classes.includes(name))) found.push(match.index);
  }
  return found.length === 1 ? code.slice(0, found[0]).split('\n').length : undefined;
}
