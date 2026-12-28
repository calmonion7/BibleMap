// nginx 대신 빌드한 화면(frontend/dist)과 API 를 한 주소로 낸다. nginx/nginx.conf 의 /health · /api/ · 정적 파일 규칙만 따른다(속도 제한과 /review/ 는 없다).
// 사용:  node serve.mjs <포트> <API 포트> <dist 폴더>
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const [port, api, dist] = process.argv.slice(2), root = path.resolve(dist);
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
http.createServer((q, r) => {
  const url = new URL(q.url, "http://x");
  if (url.pathname === "/health" || url.pathname.startsWith("/api/")) {
    const up = http.request({ host: "127.0.0.1", port: api, method: q.method, path: q.url.replace(/^\/api\//, "/"), headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
    up.on("error", () => r.writeHead(502).end());
    return q.pipe(up);
  }
  let f = path.join(root, decodeURIComponent(url.pathname));
  if (!f.startsWith(root + path.sep) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) {
    if (/\.(js|css|png|jpe?g|gif|ico|svg|woff2?)$/i.test(f)) return r.writeHead(404).end();
    f = path.join(root, "index.html");
  }
  r.writeHead(200, { "Content-Type": TYPE[path.extname(f)] ?? "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
}).listen(Number(port), "127.0.0.1");
