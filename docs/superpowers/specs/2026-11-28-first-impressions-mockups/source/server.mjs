// Throwaway: serves the game's public/ folder, and this folder under /mock/.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const PUBLIC = new URL("../../../../../public", import.meta.url).pathname;
const MOCK = path.dirname(new URL(import.meta.url).pathname);
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = url.startsWith("/mock/") ? path.join(MOCK, url.slice(6)) : path.join(PUBLIC, url);
  if (!file.startsWith(MOCK) && !file.startsWith(PUBLIC)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(data);
  });
}).listen(4599, () => console.log("mock server on 4599"));
