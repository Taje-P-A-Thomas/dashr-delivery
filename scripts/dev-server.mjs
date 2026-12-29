// Local stand-in for Vercel: serves the web export from dist/ and runs the api/ functions.
//   npm run build:web
//   DATABASE_URL=postgres://... npm run dev:server     (then open http://localhost:3000)
import { createReadStream, existsSync, statSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const DIST = join(process.cwd(), 'dist');
const ROUTES = ['auth', 'catalogue', 'dispatch', 'health', 'jobs', 'order', 'orders'];
const handlers = Object.fromEntries(
  await Promise.all(ROUTES.map(async (name) => [name, await import(`../api/${name}.ts`)])),
);
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf',
};

async function api(name, req, res) {
  const handler = handlers[name]?.[req.method];
  if (!handler) return res.writeHead(404).end();
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress ?? 'local' },
    body: req.method === 'GET' || req.method === 'OPTIONS' ? undefined : Buffer.concat(chunks),
  });
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const match = /^\/api\/([a-z]+)$/.exec(path);
  if (match) return void api(match[1], req, res).catch(() => res.writeHead(500).end());
  let file = normalize(join(DIST, path));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Parcelwise on http://localhost:${PORT}`));
