import { open, readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { ROOT_NAME, isDriveId, validateMessage } from './contracts.mjs';
import { folderBytes } from './usage.mjs';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FIELDS = 'id,name,size,mimeType,appProperties,createdTime,modifiedTime,trashed';
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
const queryValue = value => String(value).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
export class DriveClient {
  constructor(auth, { fetchImpl = fetch, wait = sleep } = {}) { this.auth = auth; this.fetch = fetchImpl; this.wait = wait;this.messageRevisions=new Map(); }
  async request(url, options = {}, { retry = true, accept = [] } = {}) {
    const destination = new URL(url);
    if (destination.protocol !== 'https:' || destination.hostname !== 'www.googleapis.com') throw new Error('Unexpected Drive API address.');
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await this.fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${await this.auth.accessToken(refreshed)}` }, redirect: 'manual', signal: AbortSignal.timeout(120000) });
      } catch(error) {
        if (retry && attempt < 3) { await this.wait(500 * 2 ** attempt); continue; }
        throw new Error('Could not reach Google Drive. Check your connection and retry.', { cause: error });
      }
      if (response.ok || accept.includes(response.status)) return response;
      if (response.status === 401 && !refreshed) { refreshed = true; continue; }
      if (retry && (response.status === 429 || response.status >= 500) && attempt < 3) { await response.body?.cancel(); await this.wait(500 * 2 ** attempt); continue; }
      let detail; try { detail = await response.json(); } catch {}
      const reason = detail?.error?.errors?.[0]?.reason;
      if (response.status === 404) { const error = new Error('This file is no longer available in Drive.'); error.status = 404; throw error; }
      if (reason === 'storageQuotaExceeded') throw new Error('Your Google storage is full. Free up space and retry.');
      if (reason === 'accessNotConfigured' || reason === 'serviceDisabled' || detail?.error?.details?.some(item => item.reason === 'SERVICE_DISABLED')) throw new Error('Enable Google Drive API in the Google Cloud project, then retry.');
      if (response.status === 403) throw new Error('Google Drive denied access. Check Drive API setup and the permissions granted at sign-in.');
      const error = new Error(`Google Drive returned an error (${response.status}). Please retry.`); error.status = response.status; throw error;
    }
  }
  async json(url, options, policy) { return (await this.request(url, options, policy)).json(); }
  async list(query) {
    const files = []; let pageToken;
    do {
      const search = new URLSearchParams({ q: query, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000', orderBy: 'createdTime desc' });
      if (pageToken) search.set('pageToken',pageToken);
      const result = await this.json(`${API}/files?${search}`);
      files.push(...(result.files || [])); pageToken = result.nextPageToken;
    } while (pageToken);
    return files;
  }
  async root() {
    if (this.rootId) return this.rootId;
    const folders = await this.list("trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='relayRoot' and value='1' }");
    if (folders.length) {
      const folder = folders.at(-1);
      // Rename the app-owned folder in place; its ID and contents stay intact.
      if (['Relay transfers','Relay'].includes(folder.name)) await this.json(`${API}/files/${folder.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: ROOT_NAME }) });
      this.rootId = folder.id;
    }
    else {
      // Do not auto-retry a folder creation: an ambiguous response could create a duplicate.
      const folder = await this.json(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: ROOT_NAME, mimeType: 'application/vnd.google-apps.folder', appProperties: { relayRoot: '1' } }) }, { retry: false });
      this.rootId = folder.id;
    }
    return this.rootId;
  }
  async folderUsage(force = false) {
    if (!force && this.usage && Date.now() - this.usage.at < 30_000) return this.usage.bytes;
    const root = await this.root();
    const files = await this.list(`trashed = false and '${queryValue(root)}' in parents`);
    const bytes = folderBytes(files);
    this.usage = { bytes, at: Date.now() }; return bytes;
  }
  invalidateUsage() {this.usage=undefined;}
  async cleanupMessage(id) {return JSON.parse((await this.bytes(id,1024*1024)).toString('utf8'));}
  async replaceCleanupMessage(id,message) {await this.request(`${UPLOAD}/files/${id}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:Buffer.from(JSON.stringify(message))});}
  async ids(count) {
    const result = await this.json(`${API}/files/generateIds?count=${count}&space=drive&type=files`);
    if (!Array.isArray(result.ids) || result.ids.length !== count || result.ids.some(id => !isDriveId(id))) throw new Error('Drive could not reserve transfer IDs.');
    return result.ids;
  }
  async metadata(id) {
    if (!isDriveId(id)) throw new Error('Invalid Drive file.');
    try { return await this.json(`${API}/files/${id}?fields=${FIELDS}`); } catch(error) { if (error.status === 404) return null; throw error; }
  }
  async bytes(id, maxBytes = Infinity) {
    if (!isDriveId(id)) throw new Error('Invalid Drive file.');
    const response = await this.request(`${API}/files/${id}?alt=media`);
    if (Number(response.headers.get('content-length') || 0) > maxBytes) { await response.body?.cancel(); throw new Error('This file is too large to preview or copy. Use Download instead.'); }
    const chunks = []; let size = 0;
    for await (const chunk of response.body) { size += chunk.length; if (size > maxBytes) throw new Error('This file is too large to preview or copy. Use Download instead.'); chunks.push(Buffer.from(chunk)); }
    return Buffer.concat(chunks);
  }
  async stream(id) { if (!isDriveId(id)) throw new Error('Invalid Drive file.'); return (await this.request(`${API}/files/${id}?alt=media`)).body; }
  async multipart(metadata, bytes, mimeType) {
    const boundary = 'relay_' + randomBytes(16).toString('hex');
    const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]);
    try { return await this.json(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }); }
    catch(error) { if (error.status === 409 && metadata.id) { const existing = await this.metadata(metadata.id); if (existing) return existing; } throw error; }
  }
  async upload(file, folderId, transferId, onProgress) {
    const existing = await this.metadata(file.driveId);
    if (existing) { if (Number(existing.size) !== file.size) throw new Error('An incomplete file exists in Drive. Try sending this file again as a new message.'); onProgress(file.size); return; }
    const metadata = { id: file.driveId, name: file.name, parents: [folderId], mimeType: file.mimeType, appProperties: { relayRole: 'attachment', relayTransfer: transferId, relayVersion: '1' } };
    if (file.size <= 5 * 1024 ** 2) { await this.multipart(metadata, await readFile(file.path), file.mimeType); onProgress(file.size); return; }
    const initialized = await this.request(`${UPLOAD}/files?uploadType=resumable&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': file.mimeType, 'X-Upload-Content-Length': String(file.size) }, body: JSON.stringify(metadata) }, { retry: false });
    const location = initialized.headers.get('location');
    if (!location) throw new Error('Drive could not start the upload. Retry the message.');
    const handle = await open(file.path,'r');
    try {
      let offset = 0; let stalled = 0;
      while (offset < file.size) {
        const length = Math.min(8 * 1024 ** 2, file.size - offset);
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer,0,length,offset);
        if (bytesRead !== length) throw new Error('The local attachment changed during upload.');
        let response;
        try {
          response = await this.request(location, { method: 'PUT', headers: { 'Content-Type': file.mimeType, 'Content-Length': String(length), 'Content-Range': `bytes ${offset}-${offset+length-1}/${file.size}` }, body: buffer }, { retry: false, accept: [308] });
        } catch(error) {
          // Query the server after an uncertain PUT instead of duplicating a chunk.
          response = await this.request(location, { method: 'PUT', headers: { 'Content-Length': '0', 'Content-Range': `bytes */${file.size}` }, body: Buffer.alloc(0) }, { accept: [308] });
        }
        if (response.status === 308) {
          const range = response.headers.get('range');
          const next = range ? Number(/bytes=0-(\d+)/.exec(range)?.[1]) + 1 : 0;
          if (!Number.isSafeInteger(next) || next < 0 || next > file.size) throw new Error('Drive returned an invalid upload position.');
          if (next <= offset) { stalled++; if (stalled > 3) throw new Error('Upload stalled. Retry the message.'); await this.wait(500); } else stalled = 0;
          offset = next;
          await response.body?.cancel();
        } else { await response.json(); offset = file.size; }
        onProgress(offset);
      }
    } finally { await handle.close(); }
  }
  async commit(message, manifestId, rootId) {
    const existing = await this.metadata(manifestId);
    if (existing) return;
    await this.multipart({ id: manifestId, name: `relay-${message.id}.json`, parents: [rootId], mimeType: 'application/json', appProperties: { relayRole: 'message', relayVersion: '1' } }, Buffer.from(JSON.stringify(message)), 'application/json');
  }
  async messages(cache = {}) {
    const files = await this.list("trashed = false and appProperties has { key='relayRole' and value='message' } and appProperties has { key='relayVersion' and value='1' }");
    const records = []; const nextCache = {}; let skipped = 0; let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(6,files.length) }, async () => {
      while (cursor < files.length) {
        const file = files[cursor++];
        try {
          const revision=file.modifiedTime;
          const message = validateMessage(revision&&this.messageRevisions.get(file.id)===revision&&cache[file.id] || JSON.parse((await this.bytes(file.id,1024*1024)).toString('utf8')));
          if(revision)this.messageRevisions.set(file.id,revision);
          nextCache[file.id] = message; records.push(message);
        } catch(error) { if (error.status !== 404 && !/Invalid|JSON|too large/.test(error.message)) throw error; skipped++; }
      }
    }));
    return { records, cache: nextCache, skipped };
  }
}
