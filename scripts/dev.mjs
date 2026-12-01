import http from 'node:http';
import {loadEnvFile} from 'node:process';
import {parseArgs} from 'node:util';
import {loadAssets} from './assets.mjs';
import worker from '../worker/index.js';

try { loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const {values} = parseArgs({options: {port: {type: 'string'}, host: {type: 'string'}, strictPort: {type: 'boolean'}}});
const port = Number(values.port || process.env.PORT || 4000);
const host = values.host || process.env.HOST || '127.0.0.1';
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost:' + port);
    if (req.method === 'GET' && url.pathname === '/signin-with-chatgpt') {
      const destination = url.searchParams.get('return_to');
      const localPages = ['/#projects', '/#setup', '/#dashboard'];
      res.writeHead(303, {Location: localPages.includes(destination) ? destination : '/'}).end();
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
    const request = new Request(url, {method: req.method, headers: req.headers, body});
    const output = await worker.fetch(request, process.env, {assets: await loadAssets()});
    res.writeHead(output.status, Object.fromEntries(output.headers)).end(Buffer.from(await output.arrayBuffer()));
  } catch {
    res.writeHead(500).end('Internal server error');
  }
}).listen(port, host, () => console.log('CITY TWIN AI · http://localhost:' + port));
