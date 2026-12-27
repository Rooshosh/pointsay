/** Puts everything into dist: the command, the speech worker with its WebAssembly, and the script for the page. */
import { build } from 'esbuild';
import { chmod, copyFile, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const { resolve } = createRequire(import.meta.url);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const onnx = dirname(resolve('onnxruntime-web/wasm'));
const onnxForNode = join(onnx, 'ort.node.min.mjs');
const transformers = join(dirname(resolve('@huggingface/transformers')), 'transformers.node.mjs');

/** transformers.js loads a native module of 250 MB in Node. The WebAssembly one is a fraction of that and runs everywhere. */
const withWebAssembly = {
  name: 'with-webassembly',
  setup(build) {
    build.onResolve({ filter: /^onnxruntime-web$/ }, () => ({ path: onnxForNode }));
    build.onResolve({ filter: /^@huggingface\/transformers$/ }, () => ({ path: transformers }));
    build.onLoad({ filter: /transformers\.node\.mjs$/ }, async ({ path }) => {
      const code = await readFile(path, 'utf8');
      const native = 'requireFromHere("onnxruntime-node")';
      if (!code.includes(native)) throw new Error('transformers.js loads onnxruntime in another way now');
      return { contents: `import * as onnxForNode from 'onnxruntime-web';\n${code.replace(native, 'onnxForNode')}` };
    });
    build.onResolve({ filter: /^sharp$/ }, () => ({ path: 'sharp', namespace: 'empty' }));
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export default {}' }));
  },
};

const shared = { bundle: true, format: 'esm', logLevel: 'warning', define: { POINTSAY_VERSION: JSON.stringify(version) } };
const node = { ...shared, platform: 'node', target: 'node20' };

await rm('dist', { recursive: true, force: true });
await Promise.all([
  build({ ...node, entryPoints: ['src/cli.ts', 'src/index.ts'], outdir: 'dist', splitting: true, chunkNames: 'part-[hash]' }),
  build({
    ...node,
    entryPoints: { 'speech-worker': 'src/speech/worker.ts' },
    outdir: 'dist',
    minify: true,
    legalComments: 'none',
    plugins: [withWebAssembly],
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  }),
  build({ ...shared, format: 'iife', target: ['chrome109', 'firefox115', 'safari16.4'], minify: true, entryPoints: ['src/page/main.ts'], outfile: 'dist/page.js' }),
  build({ ...shared, format: 'iife', target: ['chrome109', 'firefox115', 'safari16.4'], minify: true, entryPoints: ['src/page/microphone.ts'], outfile: 'dist/microphone.js' }),
]);
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await copyFile(join(onnx, file), join('dist', file));
await chmod('dist/cli.js', 0o755);

if (process.argv.includes('--tests')) {
  await build({ ...node, entryPoints: ['test/tools/internals.ts'], outfile: '.test-build/internals.mjs' });
}
