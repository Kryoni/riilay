import { randomUUID } from 'node:crypto';
import { mkdir, copyFile, writeFile, stat, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { GoogleAuth, loginSession } from './oauth.mjs';
import { DriveClient } from './drive.mjs';
import { cleanupTransfers } from './cleanup.mjs';
import {deleteTransfer} from './delete-transfer.mjs';
import { validateDraft, mergeMessages, safeName, MAX_FILE_BYTES } from './contracts.mjs';
const mimeTypes = { '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.heic':'image/heic','.avif':'image/avif','.txt':'text/plain','.md':'text/markdown','.pdf':'application/pdf','.zip':'application/zip','.mp4':'video/mp4','.mov':'video/quicktime','.json':'application/json','.csv':'text/csv' };
export class RelayService {
  constructor({ store, directory, openBrowser, changed = () => {}, platform = process.platform }) { this.os = platform === 'darwin' ? 'macos' : 'windows'; this.store = store; this.directory = directory; this.openBrowser = openBrowser; this.changed = changed; this.staged = new Map(); this.remote = []; this.outbox = []; this.cache = {}; this.mode = 'disconnected'; this.syncing = false; this.lastSync = null; this.error = null; this.localMessages = []; this.storageBytes = null; }
  async initialize() {
    this.device = await this.store.read('device', { id: randomUUID(), name: this.os === 'macos' ? 'My Mac' : 'My Windows laptop' }); this.device.os = this.os; await this.store.write('device',this.device);
    this.session = await this.store.read('session',{});
    if (this.session.profile && this.session.tokens && this.session.credentials) { this.mode = 'google'; this.makeClients(); await this.loadAccount(); }
    this.localMessages = await this.store.read('local-messages',[]);
    return this.snapshot();
  }
  makeClients() {
    this.auth = new GoogleAuth({ credentials: this.session.credentials, tokens: this.session.tokens, save: async tokens => { this.session.tokens = tokens; await this.store.write('session',this.session); } });
    this.drive = new DriveClient(this.auth);
  }
  async loadAccount() {
    const data = await this.store.read('account-' + this.session.profile.id, { remote: [], outbox: [], cache: {}, lastSync: null });
    this.remote = data.remote; this.outbox = data.outbox.map(item => item.status==='queued'?item:({ ...item, status: 'failed', error: 'This send was interrupted. Retry to finish uploading.' })); this.cache = data.cache; this.lastSync = data.lastSync; this.storageBytes = data.storageBytes ?? null;
  }
  async persist() {
    if (this.mode === 'google') await this.store.write('account-' + this.session.profile.id, { remote: this.remote, outbox: this.outbox, cache: this.cache, lastSync: this.lastSync, storageBytes: this.storageBytes });
    else if (this.mode === 'local') await this.store.write('local-messages',this.localMessages);
  }
  snapshot() {
    return { mode: this.mode, configured: !!this.session?.credentials, profile: this.mode === 'google' ? this.session.profile : null, device: this.device, messages: this.mode === 'local' ? this.localMessages : mergeMessages(this.remote,this.outbox), syncing: this.syncing, signingIn: !!this.login, lastSync: this.lastSync, error: this.error, skipped: this.skipped || 0, storageBytes: this.mode === 'google' ? this.storageBytes : null, cleanupPolicy:this.cleanupPolicy };
  }
  emit() { this.changed(this.snapshot()); }
  async credentials(config) {
    if (this.busy || this.login || this.mode === 'google') throw new Error('Sign out before changing Google configuration.');
    this.session.credentials = config; await this.store.write('session',this.session); this.emit(); return this.snapshot();
  }
  async connect() {
    if (!this.session.credentials) throw new Error('Import your Google Desktop OAuth JSON in Settings first.');
    if (this.busy || this.login) throw new Error('Please wait for the current operation.');
    const credentials = this.session.credentials;
    this.login = await loginSession(credentials.clientId); this.emit();
    try {
      await this.openBrowser(this.login.url);
      const auth = new GoogleAuth({ credentials, save: async () => {} });
      await auth.exchange(await this.login.result);
      const profile = await auth.profile();
      this.session = { credentials, profile, tokens: auth.tokens };
      await this.store.write('session',this.session);
      this.mode = 'google'; this.makeClients(); await this.loadAccount(); this.error = null;
    } finally { this.login?.cancel(); this.login = null; this.emit(); }
    await this.sync(); return this.snapshot();
  }
  cancelLogin() { this.login?.cancel(); }
  async disconnect() {
    if (this.busy || this.syncing || this.login) throw new Error('Please wait for the current transfer or sign-in to finish.');
    this.session = { credentials: this.session.credentials }; await this.store.write('session',this.session);
    this.mode = 'disconnected'; this.auth = null; this.drive = null; this.remote = []; this.outbox = []; this.cache = {}; this.lastSync = null; this.error = null; this.emit(); return this.snapshot();
  }
  async localMode() {
    if (this.mode === 'google') throw new Error('Sign out of Google before entering the local sandbox.');
    if (this.login || this.busy) throw new Error('Please wait for the current operation.');
    this.mode = 'local'; this.error = null; this.emit(); return this.snapshot();
  }
  async stagePath(source) {
    const info = await stat(source);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) throw new Error('Choose a regular file up to Google Drive’s 5 TB limit.');
    const id = randomUUID(); const directory = path.join(this.directory,'attachments'); await mkdir(directory,{recursive:true});
    const name = safeName(path.basename(source)); const destination = path.join(directory,id);
    await copyFile(source,destination);
    const copied = await stat(destination);
    if (copied.size !== info.size) { await rm(destination,{force:true}); throw new Error('The file changed while it was being attached. Please attach it again.'); }
    const file = { id, path: destination, name, size: info.size, mimeType: mimeTypes[path.extname(name).toLowerCase()] || 'application/octet-stream' };
    this.staged.set(id,file); return { id, name, size: file.size, mimeType: file.mimeType };
  }
  async stageBytes({ name, bytes }) {
    if (!ArrayBuffer.isView(bytes) || bytes.byteLength > MAX_FILE_BYTES) throw new Error('Google Drive supports files up to 5 TB.');
    const directory = path.join(this.directory,'staging'); await mkdir(directory,{recursive:true});
    const source = path.join(directory,randomUUID() + '-' + safeName(name)); await writeFile(source,Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength));
    try {
      const file = await this.stagePath(source);
      const originalName = safeName(name);
      this.staged.get(file.id).name = originalName;
      return { ...file, name: originalName };
    } finally { await rm(source,{force:true}); }
  }
  async beginStage({name,size,mimeType}) {
    if(!Number.isSafeInteger(size)||size<0||size>MAX_FILE_BYTES)throw new Error('Google Drive supports files up to 5 TB.');
    const id=randomUUID(),directory=path.join(this.directory,'attachments');await mkdir(directory,{recursive:true});
    const file={id,name:safeName(name),size,mimeType:typeof mimeType==='string'&&/^[\w.+-]+\/[\w.+-]+$/.test(mimeType)?mimeType:mimeTypes[path.extname(safeName(name)).toLowerCase()]||'application/octet-stream',path:path.join(directory,id)};
    await writeFile(file.path,Buffer.alloc(0),{flag:'wx'});this.stageSessions??=new Map();this.stageSessions.set(id,{file,received:0,tail:Promise.resolve()});return id;
  }
  stageChunk({id,offset,bytes}) {
    const entry=this.stageSessions?.get(id);if(!entry||!ArrayBuffer.isView(bytes)||bytes.byteLength>4*1024**2||bytes.byteLength===0)throw new Error('Invalid attachment chunk.');
    const job=entry.tail.then(async()=>{if(offset!==entry.received||entry.received+bytes.byteLength>entry.file.size)throw new Error('Invalid attachment position.');await writeFile(entry.file.path,Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),{flag:'a'});entry.received+=bytes.byteLength;});entry.tail=job;return job;
  }
  async finishStage(id) {
    const entry=this.stageSessions?.get(id);if(!entry)throw new Error('The attachment is unavailable.');await entry.tail;
    if(entry.received!==entry.file.size||(await stat(entry.file.path)).size!==entry.file.size)throw new Error('The attachment is incomplete.');
    this.staged.set(id,entry.file);this.stageSessions.delete(id);const {name,size,mimeType}=entry.file;return {id,name,size,mimeType};
  }
  async cancelStage(id) {const entry=this.stageSessions?.get(id);if(!entry)return;await entry.tail.catch(()=>{});this.stageSessions.delete(id);await rm(entry.file.path,{force:true});}
  async unstage(id) {
    const file = this.staged.get(id); if (!file) return;
    this.staged.delete(id); await rm(file.path,{force:true});
  }
  async send(input) {
    if (this.busy&&!this.uploadTask) throw new Error('Wait for the current operation to finish.');
    if (!['google','local'].includes(this.mode)) throw new Error('Sign in or enter the local sandbox first.');
    const draft = validateDraft(input); draft.target = 'all';
    const files = draft.stagedIds.map(id => { const file = this.staged.get(id); if (!file) throw new Error('An attachment is missing. Add it again.'); return { ...file }; });
    {
      // Keep the v1 desktop platform so existing phone/Windows clients accept Mac transfers.
      const message = { version: 1, id: randomUUID(), text: draft.text, target: draft.target, createdAt: new Date().toISOString(), sender: { deviceId: this.device.id, name: this.device.name, platform: 'windows', ...(this.os === 'macos' ? { os: 'macos' } : {}) }, attachments: files.map(file => ({ id: 'local_' + file.id, name: file.name, size: file.size, mimeType: file.mimeType })) };
      const item = { message, files, status: 'queued', progress: 0 };
      if (this.mode === 'local') {
        this.localMessages.push({ ...message, status: 'local', localFiles: files.map(file => ({ ...file, id: 'local_' + file.id })) });
        await this.persist(); for (const id of draft.stagedIds) this.staged.delete(id); this.emit(); return { accepted: true };
      }
      this.enqueuing??=new Set();this.enqueuing.add(item.message.id);this.outbox.push(item);
      try{await this.persist();}catch(error){this.outbox=this.outbox.filter(pending=>pending!==item);throw error;}finally{this.enqueuing.delete(item.message.id);}
      for (const id of draft.stagedIds) this.staged.delete(id);this.emit();this.startUploads();return { accepted:true };
    }
  }
  startUploads() {
    if(this.uploadTask||this.mode!=='google'||this.syncing||this.busy)return;
    const task=(async()=>{this.busy=true;try{
      while(this.mode==='google'){const item=this.outbox.find(item=>item.status==='queued'&&!this.enqueuing?.has(item.message.id));if(!item)break;await this.deliver(item);}
    }finally{this.busy=false;this.emit();}})();
    this.uploadTask=task;
    let completed=false;void task.then(()=>{completed=true;},error=>{this.error=error.message;this.emit();}).finally(()=>{if(this.uploadTask===task)this.uploadTask=null;if(completed&&this.outbox.some(item=>item.status==='queued'&&!this.enqueuing?.has(item.message.id)))this.startUploads();});
  }
  async deliver(item) {
    try {
      item.status = 'uploading'; item.error = null; this.emit();
      const root = await this.drive.root();
      if (!item.manifestId) {
        const ids = await this.drive.ids(item.files.length+1); item.manifestId = ids.pop();
        item.files.forEach((file,i) => { file.driveId = ids[i]; item.message.attachments[i].id = ids[i]; }); await this.persist();
      }
      await this.cleanup();
      if(this.drive.cleanupMessage){
        const folder=await this.drive.metadata(root),raw=folder?.appProperties?.relayStorageLimitBytes;
        const limit=raw&&raw!=='0'?Number(raw):null;
        if(limit!==null){
          if(!Number.isSafeInteger(limit)||limit<=0)throw new Error('The riilay storage limit is invalid. Reset it in website Settings.');
          const committed=await this.drive.metadata(item.manifestId);
          const manifestBytes=Buffer.byteLength(JSON.stringify(item.message));
          let remaining=committed?0:manifestBytes;
          if(!committed)for(const file of item.files){const existing=await this.drive.metadata(file.driveId);remaining+=Math.max(0,file.size-Number(existing?.size||0));}
          if(await this.drive.folderUsage(true)+remaining>limit){
            await this.cleanup(remaining,manifestBytes+item.files.reduce((sum,file)=>sum+file.size,0));
            if(await this.drive.folderUsage(true)+remaining>limit)throw new Error('This transfer would exceed your riilay storage limit. Increase it in website Settings or remove files from Drive.');
          }
        }
      }
      const total = item.files.reduce((sum,file) => sum+file.size,0); let completed = 0; let lastUpdate = 0;
      for (const file of item.files) {
        await this.drive.upload(file,root,item.message.id,bytes => { item.progress = total ? Math.round((completed+bytes)/total*95) : 50; if (Date.now()-lastUpdate > 100) { lastUpdate = Date.now(); this.emit(); } }); completed += file.size;
      }
      await this.drive.commit(item.message,item.manifestId,root);
      this.remote.push(item.message); this.cache[item.manifestId] = item.message; this.outbox = this.outbox.filter(record => record !== item); this.lastSync = new Date().toISOString(); await this.updateUsage(true); await this.persist();
      for (const file of item.files) await rm(file.path,{force:true}).catch(() => {});
    } catch(error) { item.status = 'failed'; item.error = error.message; await this.persist(); }
    this.emit();
  }
  async retry(id) {
    if (this.mode !== 'google') throw new Error('Connect Google to retry this transfer.');
    if (this.busy&&!this.uploadTask) throw new Error('An operation is already running.');
    if (this.syncing) throw new Error('Drive is refreshing. Please retry in a moment.');
    const item = this.outbox.find(record => record.message.id === id); if (!item) throw new Error('The queued transfer was not found.');
    if(item.status==='uploading')throw new Error('This transfer is already uploading.');
    this.enqueuing??=new Set();this.enqueuing.add(id);item.status='queued';item.error=null;
    try{await this.persist();}finally{this.enqueuing.delete(id);}this.emit();this.startUploads();return this.snapshot();
  }
  async updateUsage(force = false) {
    try { if (this.drive?.folderUsage) this.storageBytes = await this.drive.folderUsage(force); }
    catch { /* Storage statistics must never turn a successful transfer into a failure. */ }
  }
  async cleanup(requiredBytes=0,transferBytes=requiredBytes) {
    if(!this.drive?.cleanupMessage)return;
    const result=await cleanupTransfers(this.drive,{requiredBytes,transferBytes,excludeIds:this.outbox.map(item=>item.message.id)});
    this.cleanupPolicy=result.policy;
    for(const removed of result.removed){delete this.cache[removed.manifestId];this.remote=this.remote.filter(message=>message.id!==removed.messageId);}
    if(result.removed.length){await this.updateUsage(true);await this.persist();this.emit();}
  }
  async deleteTransfer(messageId,fileId,expectedMode) {
    if(this.mode!=='google')throw new Error('Connect Google to delete a transfer.');
    if(this.busy||this.syncing)throw new Error('Wait for the current operation to finish, then retry.');
    if(this.outbox.some(item=>item.message.id===messageId))throw new Error('Wait for the upload to finish before deleting it.');
    this.busy=true;try{
      const result=await deleteTransfer(this.drive,{messageId,fileId,expectedMode});
      if(result.message){this.cache[result.manifestId]=result.message;this.remote=this.remote.map(message=>message.id===messageId?result.message:message);}
      else{delete this.cache[result.manifestId];this.remote=this.remote.filter(message=>message.id!==messageId);}
      await this.updateUsage(true);await this.persist();
    }finally{this.busy=false;this.emit();}
  }
  async sync() {
    if (this.mode !== 'google' || this.syncing || this.busy) return this.snapshot();
    this.syncing = true; this.error = null; this.emit();
    try {
      await this.drive.root();
      await this.cleanup();
      const result = await this.drive.messages(this.cache); this.remote = result.records; this.cache = result.cache; this.skipped = result.skipped; this.lastSync = new Date().toISOString();
      const committed = new Set(this.remote.map(message => message.id));
      const finished = this.outbox.filter(item => committed.has(item.message.id)); this.outbox = this.outbox.filter(item => !committed.has(item.message.id));
      await this.updateUsage(); await this.persist(); for (const item of finished) for (const file of item.files) await rm(file.path,{force:true}).catch(() => {});
    } catch(error) { this.error = error.message; }
    finally { this.syncing = false; this.emit();this.startUploads(); }
    return this.snapshot();
  }
  attachment(id) {
    const messages = this.mode === 'local' ? this.localMessages : [...this.remote,...this.outbox.map(item => item.message)];
    const message = messages.find(item => item.attachments.some(file => file.id === id));
    const file = message?.attachments.find(file => file.id === id); if (!file) throw new Error('The attachment was not found.');
    if (this.mode === 'local') return { ...file, path: message.localFiles.find(item => item.id === id)?.path };
    const queued = this.outbox.find(item => item.message.id === message.id)?.files.find(item => item.driveId === id || 'local_' + item.id === id);
    return { ...file, path: queued?.path };
  }
  async fileBytes(id,limit) { const file = this.attachment(id); if (file.size > limit) throw new Error('This file is too large to preview or copy. Use Download instead.'); return file.path ? readFile(file.path) : this.drive.bytes(id,limit); }
  async preview(id) {
    const file = this.attachment(id);
    const video=['video/mp4','video/webm','video/quicktime','video/ogg','video/x-m4v'].includes(file.mimeType);
    if (!video&&!['image/png','image/jpeg','image/gif','image/webp','image/avif'].includes(file.mimeType)) return null;
    if(video&&file.size>64*1024**2)throw new Error('Download this larger video to play it in your video player.');
    const bytes = await this.fileBytes(id,(video?64:20)*1024**2); return `data:${file.mimeType};base64,${bytes.toString('base64')}`;
  }
}
