import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {loadAssets} from './assets.mjs';

const worker = await readFile('worker/index.js', 'utf8');
const assets = await loadAssets();
await mkdir('dist/server', {recursive: true});
await mkdir('dist/.openai', {recursive: true});
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
await writeFile('dist/server/index.js', worker.replace('/* INLINE_ASSETS */ {}', () => JSON.stringify(assets)));
