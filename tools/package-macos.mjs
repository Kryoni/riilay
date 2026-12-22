import { downloadArtifact } from '@electron/get';
import { createPackage, getRawHeader, listPackage } from '@electron/asar';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Build on Windows without extracting Mac symlinks onto NTFS. The Python writer
// keeps the original runtime's Unix permissions and links in the final ZIP.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const metadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const version = JSON.parse(await readFile(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;
const release = path.join(root, 'release');
await mkdir(release, { recursive: true });
const staging = await mkdtemp(path.join(release, 'macos-stage-'));
const application = path.join(staging, 'app');
await mkdir(application);
for (const directory of ['dist', 'desktop', 'assets']) {
  await cp(path.join(root, directory), path.join(application, directory), { recursive: true });
}
await writeFile(path.join(application, 'package.json'), JSON.stringify({
  name: metadata.name, version: metadata.version, productName: 'riilay',
  main: metadata.main, type: metadata.type, description: metadata.description,
}));
const asar = path.join(staging, 'app.asar');
await createPackage(application, asar);
const entries = listPackage(asar);
if (entries.some(entry => /node_modules|client_secret|oauth.*\.json|\.bin$/i.test(entry))) {
  throw new Error('Unexpected private/runtime data in app archive.');
}
const integrity = createHash('sha256').update(getRawHeader(asar).headerString).digest('hex');
console.log(`Downloading/verifying Electron ${version} for Intel macOS…`);
const runtime = await downloadArtifact({ version, artifactName: 'electron', platform: 'darwin', arch: 'x64', cacheRoot: path.join(release, 'electron-cache') });
const output = path.join(release, `riilay-${metadata.version}-macOS-Intel.zip`);
const result = spawnSync(process.env.RELAY_PYTHON || 'python', [
  path.join(root, 'tools/package-macos.py'), runtime, asar,
  path.join(root, 'assets/riilay.icns'), output, metadata.version, integrity,
], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Mac archive writer failed (${result.status}).`);
console.log(`Created ${output}`);
