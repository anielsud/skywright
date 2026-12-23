// vendor/three.module.min.js: three.js r170 without its renderer (#642: the render core draws the game). three's maths,
// geometry, objects, materials (as records), textures, animation and loaders; not WebGLRenderer, its shaders, render
// targets, audio and most helpers. From three's own source, unchanged, so what is left gives the same numbers.
//   npm pack three@0.170.0 && tar xzf three-0.170.0.tgz -C DIR; npm i --prefix DIR esbuild@0.24.0
//   node tools/three.mjs DIR
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const dir = resolve(process.argv[2]), src = dir + '/package/src/', out = fileURLToPath(new URL('../vendor/three.module.min.js', import.meta.url));
const { build } = await import(pathToFileURL(dir + '/node_modules/esbuild/lib/main.js').href);
const CUT = /\/(renderers|audio)\/|\/helpers\/(?!BoxHelper|ArrowHelper)|(Cube|Stereo|Array)Camera|PMREM|Legacy|AudioLoader|ObjectLoader|LightProbe|(Video|Framebuffer)Texture|createCanvasElement|RectArea/;
writeFileSync(src + 'game.js', readFileSync(src + 'Three.js', 'utf8').split('\n').filter((l) => l.startsWith('export') && !CUT.test(l)).join('\n'));
await build({ entryPoints: [src + 'game.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: out, legalComments: 'none', banner: { js: '/**\n * @license\n * Copyright 2010-2024 Three.js Authors\n * SPDX-License-Identifier: MIT\n */' } });
console.log(out, readFileSync(out).length, 'bytes');
