import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {loadAssets} from './assets.mjs';

const worker = await readFile('worker/index.js', 'utf8');
const services = (await Promise.all(['auth','cloud-google','cloud-api','discovery-api','agent-discovery'].map(name=>readFile('worker/'+name+'.js','utf8'))))
  .map(source=>source.replace(/^(?:import|export) \{[^\n]*\}[^\n]*$/gm,'')).join('\n');
const assets = await loadAssets();
await mkdir('dist/server', {recursive: true});
await mkdir('dist/.openai', {recursive: true});
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
await writeFile('dist/server/index.js', worker.replace(/^import \{[^\n]*\}[^\n]*$/gm,'').replace('/* INLINE_ASSETS */ {}', () => JSON.stringify(assets)).replace('const assets =',()=>services+'\nconst assets ='));
