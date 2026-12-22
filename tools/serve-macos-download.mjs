import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Serve only this public app artifact on the host's private VMware NAT interface.
// No directory listing, source/config routes, account data or upload handlers.
const host = process.argv[2];
if (!host || !/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) throw new Error('Specify the private VMware NAT host address.');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = 'Relay-0.1.0-macOS-Intel.zip';
const file = path.join(root, 'release', name);
const info = await stat(file);
const server = http.createServer((request, response) => {
  if (!['GET', 'HEAD'].includes(request.method) || !['/', '/'+name].includes(request.url)) {
    response.writeHead(404); response.end('Not found'); return;
  }
  if (request.url === '/') { response.writeHead(302, { Location: '/'+name }); response.end(); return; }
  response.writeHead(200, {
    'Content-Type': 'application/zip', 'Content-Length': info.size,
    'Content-Disposition': `attachment; filename="${name}"`,
    'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
  });
  if (request.method === 'HEAD') { response.end(); return; }
  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
});
server.listen(8765, host, () => console.log(`Mac VM download: http://${host}:8765/${name}\nOnly the Mac ZIP is shared. Server stops after four hours.`));
setTimeout(() => server.close(), 4 * 60 * 60 * 1000).unref();
