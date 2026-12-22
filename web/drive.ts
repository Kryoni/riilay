import { ROOT_NAME, isDriveId, validateMessage } from '../desktop/contracts.mjs';
import type { Attachment, Message } from '../src/types.ts';
import { folderBytes } from '../desktop/usage.mjs';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FIELDS = 'id,name,size,mimeType,appProperties,createdTime,modifiedTime,trashed';
export interface DriveMetadata { id: string; name?: string; size?: string; mimeType?: string; createdTime?:string; appProperties?: Record<string,string> }
export interface UploadFile extends Attachment { blob?: Blob; storageKey?:string; driveId?: string; sessionUrl?: string }
export type RecordMessage = Omit<Message, 'status'|'error'|'progress'>;
export class DriveError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } }
export class BrowserDrive {
  private token: () => string|Promise<string>;
  private fetcher: typeof fetch;
  private wait: (ms: number) => Promise<void>;
  rootId?: string;
  private usage?: { bytes: number; at: number };
  private messageRevisions=new Map<string,string>();
  private readSlice:(file:UploadFile,start:number,end:number)=>Promise<Blob>;
  invalidateUsage():void {this.usage=undefined;}
  async cleanupMessage(id:string):Promise<unknown> {return JSON.parse(await (await this.blob(id,'application/json',1024*1024)).text());}
  async replaceCleanupMessage(id:string,message:RecordMessage):Promise<void> {await this.request(`${UPLOAD}/files/${id}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:new Blob([JSON.stringify(message)])});}
  async storageLimit(): Promise<number|null> {
    const root=await this.root();if(!root)throw new Error('Your riilay folder is unavailable.');
    const metadata=await this.metadata(root);
    const raw=metadata?.appProperties?.relayStorageLimitBytes;
    if(!raw || raw==='0')return null;
    const value=Number(raw);if(!Number.isSafeInteger(value) || value<=0)throw new Error('The riilay storage limit is invalid. Reset it in Settings.');
    return value;
  }
  async setStorageLimit(bytes:number|null):Promise<void> {
    if(bytes!==null && (!Number.isSafeInteger(bytes) || bytes<=0))throw new Error('Enter a positive storage limit.');
    const root=await this.root();if(!root)throw new Error('Your riilay folder is unavailable.');
    const folder=await this.metadata(root);
    await this.json(`${API}/files/${root}?fields=${FIELDS}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{...folder?.appProperties,relayStorageLimitBytes:String(bytes??0)}})});
  }
  constructor(token: () => string|Promise<string>, options: { fetchImpl?: typeof fetch; wait?: (ms: number) => Promise<void>;readSlice?:(file:UploadFile,start:number,end:number)=>Promise<Blob> } = {}) {
    this.token = token; this.fetcher = options.fetchImpl || globalThis.fetch.bind(globalThis);
    this.wait = options.wait || (ms => new Promise(resolve => setTimeout(resolve, ms)));
    this.readSlice=options.readSlice|| (async(file,start,end)=>{if(!file.blob)throw new Error('The local attachment is unavailable.');return file.blob.slice(start,end,file.mimeType);});
  }
  async request(url: string, options: RequestInit = {}, policy: { retry?: boolean; accept?: number[] } = {}): Promise<Response> {
    const address = new URL(url);
    if (address.protocol !== 'https:' || address.hostname !== 'www.googleapis.com' || address.username || address.password) throw new Error('Unexpected Drive API address.');
    for (let attempt = 0; ; attempt++) {
      const token = await this.token(); // Authentication failures must not be retried as network failures.
      let response: Response;
      try {
        const headers = new Headers(options.headers); headers.set('Authorization', `Bearer ${token}`);
        response = await this.fetcher(url, { ...options, headers, redirect: 'error', signal: AbortSignal.timeout(120000) });
      } catch {
        if (policy.retry !== false && attempt < 3) { await this.wait(500 * 2 ** attempt); continue; }
        throw new Error('Could not reach Drive. Check your connection, then retry.');
      }
      if (response.ok || policy.accept?.includes(response.status)) return response;
      if (response.status === 401) throw new DriveError('Reconnect Google to continue. Your upload is saved for retry.', 401);
      if (policy.retry !== false && (response.status === 429 || response.status >= 500) && attempt < 3) {
        await response.body?.cancel(); await this.wait(500 * 2 ** attempt); continue;
      }
      let detail: { error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] } } | undefined;
      try { detail = await response.json(); } catch { /* Non-JSON errors still have an HTTP status. */ }
      const reason = detail?.error?.errors?.[0]?.reason;
      if (response.status === 404) throw new DriveError('This file is no longer available in Drive.', 404);
      if (reason === 'storageQuotaExceeded') throw new DriveError('Your Google storage is full. Free up space, then retry.', response.status);
      if (reason === 'accessNotConfigured' || reason === 'serviceDisabled' || detail?.error?.details?.some(item => item.reason === 'SERVICE_DISABLED')) throw new DriveError('Enable Google Drive API in your riilay project, then retry.', response.status);
      if (response.status === 403) throw new DriveError('Drive denied access. Check that you allowed riilay to access its Drive files.', 403);
      throw new DriveError(`Drive returned an error (${response.status}). Please retry.`, response.status);
    }
  }
  async json<T>(url: string, options?: RequestInit, policy?: { retry?: boolean; accept?: number[] }): Promise<T> { return (await this.request(url, options, policy)).json(); }
  async list(query: string): Promise<DriveMetadata[]> {
    const files: DriveMetadata[] = []; let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ q: query, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000', orderBy: 'createdTime desc' });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await this.json<{ files?: DriveMetadata[]; nextPageToken?: string }>(`${API}/files?${params}`);
      if (!Array.isArray(page.files)) throw new Error('Drive returned an invalid file list.');
      files.push(...page.files); pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }
  async folderUsage(force = false): Promise<number> {
    if (!force && this.usage && Date.now() - this.usage.at < 30_000) return this.usage.bytes;
    const root = await this.root();
    const files = await this.list(`trashed = false and '${root}' in parents`);
    const bytes = folderBytes(files);
    this.usage = { bytes, at: Date.now() }; return bytes;
  }
  async ids(count: number): Promise<string[]> {
    const result = await this.json<{ ids: string[] }>(`${API}/files/generateIds?count=${count}&space=drive&type=files`);
    if (!Array.isArray(result.ids) || result.ids.length !== count || !result.ids.every(isDriveId)) throw new Error('Drive could not reserve transfer IDs.');
    return result.ids;
  }
  async metadata(id: string): Promise<DriveMetadata | null> {
    if (!isDriveId(id)) throw new Error('Invalid Drive file.');
    try { return await this.json<DriveMetadata>(`${API}/files/${id}?fields=${FIELDS}`); }
    catch (error) { if (error instanceof DriveError && error.status === 404) return null; throw error; }
  }
  async root(create = true): Promise<string | null> {
    if (this.rootId) return this.rootId;
    const folders = await this.list("trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='relayRoot' and value='1' }");
    if (folders.length) {
      const folder = folders.at(-1)!;
      if (['Relay transfers','Relay'].includes(folder.name || '')) await this.json(`${API}/files/${folder.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: ROOT_NAME }) });
      this.rootId = folder.id; return this.rootId;
    }
    if (!create) return null;
    const [id] = await this.ids(1);
    try {
      await this.json(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name: ROOT_NAME, mimeType: 'application/vnd.google-apps.folder', appProperties: { relayRoot: '1' } }) });
    } catch (error) {
      // A response can be lost after creation; a reserved ID makes the retry safe.
      if (!(error instanceof DriveError && error.status === 409) || !(await this.metadata(id))) throw error;
    }
    this.rootId = id; return id;
  }
  async blob(id: string, mimeType: string, maxBytes: number): Promise<Blob> {
    if (!isDriveId(id)) throw new Error('Invalid Drive file.');
    const response = await this.request(`${API}/files/${id}?alt=media`);
    if (Number(response.headers.get('content-length') || 0) > maxBytes) { await response.body?.cancel(); throw new Error('This file is too large for this phone action. Open it in Drive.'); }
    if (!response.body) throw new Error('Drive returned an empty download.');
    const reader = response.body.getReader(); const chunks: ArrayBuffer[] = []; let size = 0;
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > maxBytes) throw new Error('This file is too large for this phone action. Open it in Drive.'); chunks.push(value.slice().buffer); }
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
    return new Blob(chunks, { type: mimeType });
  }
  async multipart(metadata: Record<string, unknown>, bytes: Blob, mimeType: string): Promise<DriveMetadata> {
    const boundary = 'relay_' + crypto.randomUUID().replaceAll('-', '');
    const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`, bytes, `\r\n--${boundary}--\r\n`]);
    try { return await this.json<DriveMetadata>(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }); }
    catch (error) {
      if (error instanceof DriveError && error.status === 409 && typeof metadata.id === 'string') { const existing = await this.metadata(metadata.id); if (existing) return existing; }
      throw error;
    }
  }
  private offset(response: Response, size: number): number {
    const range = response.headers.get('range');
    const match = range && /^bytes=0-(\d+)$/.exec(range);
    if (range && !match) throw new Error('Drive returned an invalid upload position.');
    const offset = match ? Number(match[1]) + 1 : 0;
    if (!Number.isSafeInteger(offset) || offset > size) throw new Error('Drive returned an invalid upload position.');
    return offset;
  }
  async upload(file: UploadFile, folderId: string, transferId: string, progress: (bytes: number) => void, persist: () => Promise<void>): Promise<void> {
    if (!file.driveId) throw new Error('The upload has no reserved file ID.');
    const existing = await this.metadata(file.driveId);
    if (existing) {
      if (Number(existing.size) !== file.size || existing.appProperties?.relayTransfer !== transferId) throw new Error('An unexpected file exists at this upload ID.');
      progress(file.size); return;
    }
    const metadata = { id: file.driveId, name: file.name, parents: [folderId], mimeType: file.mimeType, appProperties: { relayRole: 'attachment', relayTransfer: transferId, relayVersion: '1' } };
    if (file.size <= 5 * 1024 ** 2) { await this.multipart(metadata, await this.readSlice(file,0,file.size), file.mimeType); progress(file.size); return; }
    let offset = 0;
    if (file.sessionUrl) {
      try {
        const status = await this.request(file.sessionUrl, { method: 'PUT', headers: { 'Content-Range': `bytes */${file.size}` }, body: new Blob([]) }, { accept: [308] });
        if (status.ok) { progress(file.size); return; }
        offset = this.offset(status, file.size); await status.body?.cancel();
      } catch (error) { if (!(error instanceof DriveError && error.status === 404)) throw error; file.sessionUrl = undefined; await persist(); }
    }
    if (!file.sessionUrl) {
      const initialized = await this.request(`${UPLOAD}/files?uploadType=resumable&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': file.mimeType, 'X-Upload-Content-Length': String(file.size) }, body: JSON.stringify(metadata) }, { retry: false });
      const location = initialized.headers.get('location');
      if (!location) throw new Error('Drive could not start the upload. Retry the message.');
      const address = new URL(location);
      if (address.protocol !== 'https:' || address.hostname !== 'www.googleapis.com') throw new Error('Unexpected upload address.');
      file.sessionUrl = location; await persist();
    }
    let stalled = 0;
    while (offset < file.size) {
      const end = Math.min(offset + 4 * 1024 ** 2, file.size);
      let response: Response;
      try {
        response = await this.request(file.sessionUrl, { method: 'PUT', headers: { 'Content-Type': file.mimeType, 'Content-Range': `bytes ${offset}-${end-1}/${file.size}` }, body: await this.readSlice(file,offset,end) }, { retry: false, accept: [308] });
      } catch (error) {
        if (error instanceof DriveError && [401,403,404].includes(error.status)) throw error;
        response = await this.request(file.sessionUrl, { method: 'PUT', headers: { 'Content-Range': `bytes */${file.size}` }, body: new Blob([]) }, { accept: [308] });
      }
      if (response.ok) { progress(file.size); return; }
      const next = this.offset(response, file.size); await response.body?.cancel();
      if (next <= offset) { if (++stalled > 3) throw new Error('The upload stalled. Retry when your connection improves.'); await this.wait(500); } else stalled = 0;
      offset = next; progress(offset);
    }
    // A 308 acknowledging every byte is not a commit receipt. Probe once more.
    const completed = await this.request(file.sessionUrl, { method: 'PUT', headers: { 'Content-Range': `bytes */${file.size}` }, body: new Blob([]) }, { accept: [308] });
    if (!completed.ok) throw new Error('Drive has not finished this file. Retry the upload.');
  }
  async commit(message: RecordMessage, manifestId: string, rootId: string): Promise<void> {
    const existing = await this.metadata(manifestId);
    if (existing) { if (existing.appProperties?.relayRole !== 'message') throw new Error('Unexpected transfer record in Drive.'); return; }
    await this.multipart({ id: manifestId, name: `relay-${message.id}.json`, parents: [rootId], mimeType: 'application/json', appProperties: { relayRole: 'message', relayVersion: '1' } }, new Blob([JSON.stringify(message)]), 'application/json');
  }
  async messages(cache: Record<string, RecordMessage> = {}): Promise<{ records: RecordMessage[]; cache: Record<string, RecordMessage>; skipped: number }> {
    const files = await this.list("trashed = false and appProperties has { key='relayRole' and value='message' } and appProperties has { key='relayVersion' and value='1' }");
    const records: RecordMessage[] = []; const nextCache: Record<string, RecordMessage> = {}; let skipped = 0; let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(4, files.length) }, async () => {
      while (cursor < files.length) {
        const file = files[cursor++];
        try { const revision=(file as DriveMetadata&{modifiedTime?:string}).modifiedTime;const message = validateMessage(revision&&this.messageRevisions.get(file.id)===revision&&cache[file.id] || JSON.parse(await (await this.blob(file.id, 'application/json', 1024*1024)).text())); if(revision)this.messageRevisions.set(file.id,revision);nextCache[file.id] = message; records.push(message); }
        catch (error) { if (!(error instanceof DriveError && error.status === 404) && !/Invalid|JSON|too large/.test((error as Error).message)) throw error; skipped++; }
      }
    }));
    return { records, cache: nextCache, skipped };
  }
}
