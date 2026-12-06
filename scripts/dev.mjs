import http from 'node:http';
import {loadEnvFile} from 'node:process';
import {parseArgs} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {loadAssets} from './assets.mjs';
import worker from '../worker/index.js';

try { loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const {values} = parseArgs({options: {port: {type: 'string'}, host: {type: 'string'}, strictPort: {type: 'boolean'}}});
const port = Number(values.port || process.env.PORT || 4000);
const host = values.host || process.env.HOST || '127.0.0.1';
const db=new DatabaseSync(process.env.DATA_AI_AUTH_FILE||'.data-ai-auth.sqlite');
db.exec(readFileSync(new URL('../worker/auth-schema.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../worker/cloud-schema.sql',import.meta.url),'utf8'));
const AUTH_DB={prepare(sql){return {bind(...args){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args),all:()=>({results:db.prepare(sql).all(...args)})};}};}};
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://'+(req.headers.host||'localhost:'+port));
    if (req.method === 'GET' && url.pathname === '/signin-with-chatgpt') {
      res.writeHead(303, {Location:'/\u0023account'}).end();
      return;
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 64 * 1024) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const controller=new AbortController();
    res.once('close',()=>{if(!res.writableEnded)controller.abort();});
    const request = new Request(url, {method: req.method, headers: req.headers, body,signal:controller.signal});
    const output = await worker.fetch(request, {...process.env,AUTH_DB}, {assets: await loadAssets()});
    res.writeHead(output.status, Object.fromEntries(output.headers));
    if(output.body) Readable.fromWeb(output.body).on('error',()=>res.destroy()).pipe(res);
    else res.end();
  } catch {
    res.writeHead(500).end('Internal server error');
  }
}).listen(port, host, () => console.log('CITY TWIN AI · http://localhost:' + port));
