import { spawn } from 'node:child_process';
import { mkdir, copyFile, stat, readdir, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export function shareFilename(name) {
  let safe = path.win32.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 160);
  if (!safe) safe = 'riilay-file';
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(safe)) safe = 'riilay-' + safe;
  return safe;
}

export async function cleanShareCache(root) {
  const base = path.resolve(root);
  for (const entry of await readdir(base, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !/^[\da-f]{8}-[\da-f-]{27}$/i.test(entry.name)) continue;
    const target = path.resolve(base, entry.name);
    if (!target.startsWith(base + path.sep)) continue;
    if (Date.now() - (await stat(target)).mtimeMs > 86400000) await rm(target, { recursive: true, force: true });
  }
}

export async function prepareShare(service, directory, data) {
  if (!data || typeof data !== 'object' || (data.text != null && (typeof data.text !== 'string' || data.text.length > 32000))) throw new Error('Invalid share request.');
  if (data.fileId != null) {
    if (typeof data.fileId !== 'string') throw new Error('Invalid attachment.');
    const file = service.attachment(data.fileId);
    const folder = path.join(directory, randomUUID()); await mkdir(folder, { recursive: true });
    const destination = path.join(folder, shareFilename(file.name));
    try {
      if (file.path) await copyFile(file.path, destination);
      else await pipeline(Readable.fromWeb(await service.drive.stream(data.fileId)), createWriteStream(destination));
      if ((await stat(destination)).size !== file.size) throw new Error('The download was incomplete. Please retry.');
      return { file: destination };
    } catch (error) { await rm(destination, { force: true }).catch(() => {}); throw error; }
  }
  if (!data.text) throw new Error('Choose text or a file to share.');
  return { text: data.text };
}

export function openWindowsShare(executable, data, bounds, spawnImpl = spawn) {
  return new Promise((resolve, reject) => {
    // Data travels over stdin, never in a command line or shell expression.
    const child = spawnImpl(executable, [String(Math.round(bounds.x + bounds.width / 2)), String(Math.round(bounds.y + bounds.height / 2))], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let ready = false, output = '';
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Windows sharing did not open. Try Copy or Download.')); }, 15000);
    child.stdout.on('data', bytes => { output = (output + bytes.toString()).slice(-100); if (!ready && output.includes('READY')) { ready = true; clearTimeout(timeout); resolve(); } });
    child.stderr.on('data', () => {}); // Helper errors contain no item contents.
    child.on('error', () => { clearTimeout(timeout); if (!ready) reject(new Error('Windows sharing is unavailable. Try Copy or Download.')); });
    child.on('exit', () => { clearTimeout(timeout); if (!ready) reject(new Error('Windows could not open the share sheet. Try Copy or Download.')); });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(data));
  });
}
