const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DEFAULT_PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8"
};

function createServer() {
  return http.createServer((req, res) => {
    const hostHeader = req.headers.host || `${HOST}:${DEFAULT_PORT}`;
    const reqUrl = new URL(req.url || "/", `http://${hostHeader}`);
    let pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === "/") {
      res.writeHead(302, { Location: "/dashboard/" });
      res.end();
      return;
    }
    if (pathname === "/dashboard" || pathname === "/dashboard/") {
      pathname = "/dashboard/index.html";
    }

    const resolved = path.resolve(ROOT, "." + pathname);
    if (!resolved.startsWith(ROOT + path.sep) && resolved !== ROOT) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.stat(resolved, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": contentType });
      fs.createReadStream(resolved).pipe(res);
    });
  });
}

function listenWithFallback(server, candidates) {
  const [port, ...rest] = candidates;
  server.once("error", (err) => {
    if ((err.code === "EACCES" || err.code === "EADDRINUSE") && !process.env.PORT && rest.length > 0) {
      listenWithFallback(server, rest);
      return;
    }
    throw err;
  });
  server.listen(port, HOST, () => {
    const actualPort = server.address().port;
    console.log(`Superstore Dashboard running at http://${HOST}:${actualPort}/dashboard/`);
  });
}

if (require.main === module) {
  const server = createServer();
  const candidates = process.env.PORT ? [DEFAULT_PORT] : [3000, 4173, 5173, 8888, 0];
  listenWithFallback(server, candidates);
}

module.exports = { createServer };
