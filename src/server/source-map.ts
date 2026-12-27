/** Just enough of source maps (ECMA-426) to answer one question: which line of which file is this? */

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

interface MapFile {
  sources?: (string | null)[];
  sourceRoot?: string;
  mappings?: string;
  sections?: { offset: { line: number; column: number }; map: MapFile }[];
}

export interface Place {
  /** As an address, or as the build tool wrote it. */
  file: string;
  line: number;
}

export class SourceMap {
  /** @param from where the map came from, which its paths are relative to */
  constructor(
    private readonly file: MapFile,
    private readonly from: URL,
  ) {}

  /** @param line and column from 1, as in a stack trace */
  find(line: number, column: number): Place | undefined {
    return this.lookIn(this.file, line - 1, column - 1);
  }

  private lookIn(file: MapFile, line: number, column: number): Place | undefined {
    if (file.sections) {
      const section = file.sections.findLast(({ offset }) => offset.line < line || (offset.line === line && offset.column <= column));
      if (!section) return undefined;
      const { offset, map } = section;
      return this.lookIn(map, line - offset.line, line === offset.line ? column - offset.column : column);
    }
    const found = findMapping(file.mappings ?? '', line, column);
    const source = found && file.sources?.[found.source];
    if (!source) return undefined;
    const path = (file.sourceRoot ? file.sourceRoot.replace(/\/?$/, '/') : '') + source;
    const isPlain = !/^[a-z][a-z+.-]*:/i.test(path);
    return { file: isPlain ? new URL(path, this.from).href : path, line: found.line + 1 };
  }
}

function findMapping(mappings: string, line: number, column: number): { source: number; line: number } | undefined {
  let source = 0;
  let originalLine = 0;
  let best: { source: number; line: number } | undefined;
  const lines = mappings.split(';');
  for (let i = 0; i <= line && i < lines.length; i++) {
    let generatedColumn = 0;
    for (const segment of lines[i] ? lines[i].split(',') : []) {
      const values = decode(segment);
      generatedColumn += values[0];
      if (values.length < 4) continue;
      source += values[1];
      originalLine += values[2];
      if (i === line && (generatedColumn <= column || !best)) best = { source, line: originalLine };
    }
  }
  return best;
}

function decode(segment: string): number[] {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const letter of segment) {
    const digit = DIGITS.indexOf(letter);
    value += (digit & 31) << shift;
    shift += 5;
    if (digit & 32) continue;
    values.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = shift = 0;
  }
  return values;
}

/** @returns the source map of served code, if it has one */
export async function readMap(url: URL): Promise<SourceMap | undefined> {
  const code = await fetchText(url);
  const place = code?.match(/\/\/[#@] sourceMappingURL=(\S+)\s*(?:\/\/[^\n]*\s*)*$/)?.[1] ?? code?.match(/.*\/\/[#@] sourceMappingURL=(\S+)/s)?.[1];
  if (!place) return undefined;
  const inline = /^data:[^,]*?(;base64)?,(.*)$/s.exec(place);
  const from = inline ? url : new URL(place, url);
  const text = inline ? (inline[1] ? Buffer.from(inline[2], 'base64').toString() : decodeURIComponent(inline[2])) : await fetchText(from);
  return text ? new SourceMap(JSON.parse(text), from) : undefined;
}

export async function fetchText(url: URL): Promise<string | undefined> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(5000) });
  return answer.ok ? answer.text() : undefined;
}
