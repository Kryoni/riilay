import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const host = process.argv[2];
const guest = process.argv[3];
const privateIPv4 = value => /^192\.168\.\d{1,3}\.\d{1,3}$/.test(value || '') && value.split('.').every(part => Number(part) <= 255);
if (!privateIPv4(host) || (guest && !privateIPv4(guest))) throw new Error('Specify the private host address and optional Mac VM IPv4 address.');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = 'Relay-iOS-Xcode.zip';
const file = path.join(root, 'release', name);
const server = http.createServer(async (request, response) => {
  const peer = request.socket.remoteAddress?.replace(/^::ffff:/, '');
  if (guest && peer !== guest && peer !== host) {
    response.writeHead(403); response.end('This download is restricted to the Mac VM.'); return;
  }
  if (!['GET', 'HEAD'].includes(request.method) || request.url !== '/'+name) {
    response.writeHead(404); response.end('Not found'); return;
  }
  try {
    const info = await stat(file);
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
  } catch { response.writeHead(503); response.end('Package unavailable'); }
});
server.listen(8766, host, () => console.log(`Mac VM source download: http://${host}:8766/${name}\nOnly the iOS source ZIP is shared. Server stops after four hours.`));
setTimeout(() => server.close(), 4 * 60 * 60 * 1000).unref();
