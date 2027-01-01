/** Puts the demo page into .demo: pointsay without its server, on the bicycle shop from test/agent. */
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const { resolve: find } = createRequire(import.meta.url);
const onnx = dirname(find('onnxruntime-web/wasm'));
const transformers = join(dirname(find('@huggingface/transformers')), 'transformers.web.js');
const demo = resolve('demo');
const out = resolve('.demo');

const withoutServer = {
  name: 'without-server',
  setup(build) {
    build.onResolve({ filter: /^\.\/api\.js$/ }, () => ({ path: join(demo, 'api.ts') }));
    build.onResolve({ filter: /^node:|^\.\/source-map\.js$/ }, () => ({ path: join(demo, 'no-files.ts') }));
    build.onResolve({ filter: /^@huggingface\/transformers$/ }, () => ({ path: transformers }));
    build.onResolve({ filter: /^onnxruntime-web(\/webgpu)?$/ }, () => ({ path: join(onnx, 'ort.wasm.min.mjs') }));
  },
};

const shared = { bundle: true, minify: true, logLevel: 'warning', target: ['chrome109', 'firefox115', 'safari16.4'] };
const page = { ...shared, format: 'iife', plugins: [withoutServer] };

await rm(out, { recursive: true, force: true });
await mkdir(out);
await Promise.all([
  build({ ...page, entryPoints: ['src/page/main.ts'], outfile: join(out, 'pointsay.js') }),
  build({ ...page, entryPoints: ['src/page/microphone.ts'], outfile: join(out, 'microphone.js') }),
  build({ ...shared, format: 'esm', plugins: [withoutServer], entryPoints: ['demo/speech-worker.ts'], outfile: join(out, 'speech-worker.js') }),
  // A development build, as pointsay meets it on somebody's own computer: only that says where each element was written.
  build({
    ...shared,
    format: 'iife',
    absWorkingDir: resolve('test/agent/app'),
    entryPoints: ['src/main.jsx'],
    outfile: join(out, 'shop.js'),
    jsx: 'automatic',
    jsxDev: true,
    keepNames: true,
    define: { 'process.env.NODE_ENV': '"development"' },
  }),
]);
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await copyFile(join(onnx, file), join(out, file));
for (const file of ['index.html', 'demo.css']) await copyFile(join(demo, file), join(out, file));
const react = JSON.parse(await readFile(find('react/package.json'), 'utf8')).version;
const notice = await readFile('NOTICE', 'utf8');
await writeFile(join(out, 'NOTICE.txt'), `On this page: React ${react}, Copyright (c) Facebook, Inc. and its affiliates, MIT License.\n\n${notice}`);
