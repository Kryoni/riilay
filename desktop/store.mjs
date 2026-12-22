import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
export class EncryptedStore {
  constructor(directory, crypto) { this.directory = directory; this.crypto = crypto; this.tail = Promise.resolve(); }
  async read(name, fallback) {
    try { return JSON.parse(this.crypto.decryptString(await readFile(path.join(this.directory, name + '.bin')))); }
    catch(error) { if (error.code === 'ENOENT') return structuredClone(fallback); throw new Error('riilay could not read its saved data. Open it with the computer account that created it.', { cause: error }); }
  }
  write(name, value) {
    const data = JSON.stringify(value);
    const job = this.tail.catch(() => {}).then(async () => {
      if (!this.crypto.isEncryptionAvailable()) throw new Error('Your computer’s secure storage is unavailable.');
      await mkdir(this.directory, { recursive: true });
      const target = path.join(this.directory, name + '.bin');
      await writeFile(target + '.tmp', this.crypto.encryptString(data));
      await rename(target + '.tmp', target);
    });
    this.tail = job;
    return job;
  }
}
