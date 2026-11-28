import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../fixtures/site", import.meta.url)));
const port = Number(process.env.FIXTURE_PORT ?? 4321);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.resolve(root, "." + pathname);
    if (!file.startsWith(root)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    let served = file;
    const data = await fs.readFile(file).catch(async () => {
      served = path.join(file, "index.html");
      return fs.readFile(served);
    });
    response.writeHead(200, {
      "content-type": TYPES[path.extname(served).toLowerCase()] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    response.end(data);
  } catch {
    response.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end(
      "<!doctype html><html><head><title>Not found</title></head><body><h1>404</h1></body></html>",
    );
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`fixture server listening on http://127.0.0.1:${port}`);
});
