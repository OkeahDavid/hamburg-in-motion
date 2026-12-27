import http from "node:http";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createApiHandler } from "./server.js";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const handle = createApiHandler();
const assets: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" },
  "/tracker-paths.json": { file: "tracker-paths.json", type: "application/json; charset=utf-8" },
  "/tracker-trips.json": { file: "tracker-trips.json", type: "application/json; charset=utf-8" },
  "/leaflet.css": { file: "leaflet.css", type: "text/css; charset=utf-8" },
  ...Object.fromEntries(["layers.png","layers-2x.png","marker-icon.png","marker-icon-2x.png","marker-shadow.png"].map(file=>["/images/"+file,{file:"images/"+file,type:"image/png"}])),
  "/style.css": { file: "style.css", type: "text/css; charset=utf-8" },
  "/maplibre-gl.css": { file: "maplibre-gl.css", type: "text/css; charset=utf-8" },
  "/maplibre-gl-worker.mjs": { file: "maplibre-gl-worker.mjs", type: "text/javascript; charset=utf-8" },
  ...Object.fromEntries(["fraunces.woff","plex-regular.woff","plex-bold.woff"].map(file=>["/fonts/"+file,{file:"fonts/"+file,type:"font/woff"}])),
};
const server = http.createServer(async (req, res) => {
  try {
    const method = req.method || "GET";
    const url = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
    const asset = Object.hasOwn(assets, url.pathname) && assets[url.pathname];
    if (asset && (method === "GET" || method === "HEAD")) {
      const data = await readFile(new URL("../client/" + asset.file, import.meta.url));
      res.writeHead(200, { "Content-Type": asset.type, "Cache-Control": "no-cache" });
      res.end(method === "HEAD" ? undefined : data);
      return;
    }
    if (url.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach(item => headers.append(key, item));
      else if (value !== undefined) headers.set(key, value);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 65536) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Request too large" }));
        return;
      }
      chunks.push(chunk);
    }
    const body = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(Buffer.concat(chunks));
    const result = await handle(new Request(url, { method, headers, body }));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]), res);
    else res.end();
  } catch {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});
server.listen(port, host, () => console.log(`Hamburg in Motion running at http://${host}:${port}`));
