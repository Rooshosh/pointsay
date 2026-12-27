import { readFile } from 'node:fs/promises';

/** @returns the samples of a 16-bit mono file as written by test/quality/make.py */
export async function readWav(file) {
  const bytes = await readFile(file);
  const rate = bytes.readUInt32LE(24);
  const begin = bytes.indexOf('data') + 8;
  return { rate, samples: new Int16Array(bytes.buffer.slice(bytes.byteOffset + begin, bytes.byteOffset + bytes.length)) };
}
