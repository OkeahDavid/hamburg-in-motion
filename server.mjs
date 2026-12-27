import http from 'node:http';
import worker from './dist/server/index.js';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 1_000_000;

const server = http.createServer(async (req, res) => {
  try {
    const method = req.method || 'GET';
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach(item => headers.append(k, item));
      else if (v !== undefined) headers.set(k, v);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413, {'Content-Type':'application/json'});
        return res.end(JSON.stringify({error:'Request too large'}));
      }
      chunks.push(chunk);
    }
    const body = method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks);
    const request = new Request(new URL(req.url || '/', 'http://localhost'), {method, headers, body});
    const result = await worker.fetch(request);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    res.writeHead(500, {'Content-Type':'application/json'});
    res.end(JSON.stringify({error:'Internal server error'}));
    console.error(error.message);
  }
});
server.listen(port, host, () => console.log(`Hamburg in Motion running at http://${host}:${port}`));
