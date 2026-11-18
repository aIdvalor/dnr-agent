// Minimal static server for the e2e tests and screenshots (no deps). Serves out/ under the Pages base path.
// serve(rootDir, base) -> {url, origin, close}
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
export function serve(root, base = '/dnr-agent') {
  const srv = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith(base + '/')) { res.writeHead(404); return res.end('not found'); }
    p = p.slice(base.length);
    let f = normalize(join(root, p));
    if (!f.startsWith(normalize(root))) { res.writeHead(403); return res.end(); }
    try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch {}
    try { const b = await readFile(f); res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(b); }
    catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => {
    const origin = `http://127.0.0.1:${srv.address().port}`;
    ok({ origin, url: `${origin}${base}/`, close: () => srv.close() });
  }));
}
