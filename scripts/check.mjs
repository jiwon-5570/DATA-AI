import {readdir, readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve, relative, dirname} from 'node:path';
import {assetManifest} from './assets.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sourceDirectories=['public','scripts','worker','test'];

async function filesIn(directory) {
  const entries=await readdir(resolve(root,directory),{recursive:true,withFileTypes:true}).catch(error=>{
    if (error.code==='ENOENT') return [];
    throw error;
  });
  return entries.filter(entry=>entry.isFile() && /\.(?:js|mjs)$/.test(entry.name))
    .map(entry=>resolve(entry.parentPath,entry.name));
}

const files=(await Promise.all(sourceDirectories.map(filesIn))).flat().sort();
for (const file of files) {
  const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
  if (result.status!==0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exit(result.status ?? 1);
  }
}

const servedFiles=new Set(Object.values(assetManifest).map(([file])=>file));
const publicFiles=(await readdir(resolve(root,'public'),{recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile())
  .map(entry=>relative(resolve(root,'public'),resolve(entry.parentPath,entry.name)).replaceAll('\\','/'));
const missingAssets=publicFiles.filter(file=>!servedFiles.has(file));
if (missingAssets.length) throw new Error(`scripts/assets.mjs에 등록되지 않은 public 파일: ${missingAssets.join(', ')}`);

const appSource=await readFile(resolve(root,'public/app.js'),'utf8');
for (const match of appSource.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)) {
  const imported=match[1].slice(2);
  if (!servedFiles.has(imported)) throw new Error(`배포 자산에 누락된 app.js import: ${imported}`);
}

console.log(`문법 검사 ${files.length}개 · 배포 자산 ${servedFiles.size}개 확인`);
