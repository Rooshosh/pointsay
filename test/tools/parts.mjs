import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

/** @returns a script that puts the page's parts into `window.parts` */
export async function buildParts() {
  const entry = fileURLToPath(new URL('page-parts.ts', import.meta.url));
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: 'iife' });
  return outputFiles[0].text;
}
