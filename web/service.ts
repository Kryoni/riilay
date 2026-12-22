import type { AppState, Attachment, Message, Target } from '../src/types';
import { validateDraft, mergeMessages, safeName,MAX_FILE_BYTES } from '../desktop/contracts.mjs';
import { GoogleWebAuth, type Profile } from './auth';
import { BrowserDrive, DriveError, type RecordMessage, type UploadFile } from './drive';
import { BrowserStore } from './storage';
import { GOOGLE_WEB_CLIENT_ID } from './config';
import { browserPlatform, defaultDeviceName } from './device';
import {cleanupPolicy,cleanupTransfers,saveCleanupPolicy,type CleanupPolicy} from '../desktop/cleanup.mjs';
import {deleteTransfer} from '../desktop/delete-transfer.mjs';
import {isHeicImage} from '../src/imageFormats';
const MAX_BUFFERED_DOWNLOAD = 64 * 1024 ** 2;
interface Pending { message: RecordMessage; files: UploadFile[]; manifestId?: string; status: 'queued'|'uploading'|'failed'; error?: string; progress: number }
interface AccountData { remote: RecordMessage[]; outbox: Pending[]; cache: Record<string, RecordMessage>; lastSync: string|null; storageBytes?: number|null; storageLimitBytes?:number|null; cleanupPolicy?:CleanupPolicy }
interface DraftData { text: string; target: Target; stagedIds: string[] }
export interface WebState extends AppState { authReady: boolean; online: boolean; pendingCount: number; driveFolderId: string|null; storageLimitBytes?:number|null; cleanupPolicy?:CleanupPolicy; device: { id: string; name: string; platform: 'iphone'|'windows' } }
const empty = (): AccountData => ({ remote: [], outbox: [], cache: {}, lastSync: null });
export class WebRelay {
  private heicPreviews=new Map<string,Promise<Blob>>();
  private store = new BrowserStore();
  private auth = new GoogleWebAuth();
  private drive = this.makeDrive();
  private makeDrive():BrowserDrive{return new BrowserDrive(()=>this.auth.accessToken(),{readSlice:async(file,start,end)=>file.storageKey?this.store.fileSlice(file.storageKey,start,end):file.blob?file.blob.slice(start,end,file.mimeType):Promise.reject(new Error('The local attachment is unavailable.'))});}
  private data = empty();
  private profile: Profile|null = null;
  private mode: AppState['mode'] = 'disconnected';
  private device = { id: '', name: defaultDeviceName(browserPlatform()), platform: browserPlatform() };
  private listeners = new Set<(state: WebState) => void>();
  private staged = new Map<string, UploadFile>();
  private busy = false;
  private syncing = false;
  private refreshTask?:Promise<void>;
  private actionTail:Promise<void>=Promise.resolve();
  private storageTail:Promise<void>=Promise.resolve();
  private uploadTask?:Promise<void>;
  private signingIn = false;
  private error: string|null = null;
  private skipped = 0;
  private ready: Promise<void>;
  private key(): string { return this.mode === 'local' ? 'sandbox' : `account-${this.profile?.id}`; }
  private draftKey(): string { return `${this.key()}-draft`; }
  private stageKey(id: string): string { return `${this.key()}-stage-${id}`; }
  constructor() { this.ready = this.initialize(); }
  private async initialize(): Promise<void> {
    const platform = browserPlatform();
    const saved = await this.store.read('device', { id: crypto.randomUUID(), name: defaultDeviceName(platform), platform });
    this.device = { ...saved, platform };
    if (['My iPhone','My Windows browser'].includes(this.device.name)) this.device.name = defaultDeviceName(platform);
    await this.store.write('device', this.device);
    this.auth.clientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || GOOGLE_WEB_CLIENT_ID;
    await this.auth.setup();
    try {
      const restored = await this.auth.restore();
      if (restored) {
        this.profile = restored; this.mode = 'google';
        await this.store.write('last-account', restored); await this.load();
      }
    } catch { /* Offline mode keeps this device's cached history and drafts. */ }
    if (this.auth.clientId) void this.auth.preload().catch(() => {});
    this.emit();
    if (this.auth.ready()) void this.sync();
  }
  private async load(): Promise<void> {
    this.data = await this.store.read(this.key(), empty());
    this.recoverInterrupted();
    const draft = await this.store.read<DraftData>(this.draftKey(), { text: '', target: 'all', stagedIds: [] });
    this.staged.clear();
    for (const id of draft.stagedIds) { const file = await this.store.read<UploadFile|null>(this.stageKey(id), null); if (file) this.staged.set(id, file); }
  }
  private recoverInterrupted(): void {
    if (this.mode === 'google') this.data.outbox.forEach(item => { if (item.status === 'uploading') { item.status = 'failed'; item.error = 'This upload was interrupted. Reconnect Google and retry.'; } });
  }
  private storageLock<T>(action:()=>Promise<T>):Promise<T> {
    const job=this.storageTail.then(async():Promise<T>=>{if(navigator.locks)return await navigator.locks.request('relay-web-outbox',{},async()=>await action());return await action();});
    this.storageTail=job.then(()=>undefined,()=>undefined);return job;
  }
  private async persist(): Promise<void> {
    await this.storageLock(async()=>{
      const stored=await this.store.read(this.key(),empty());
      const ids=new Set(this.data.outbox.map(item=>item.message.id)),sent=new Set(this.data.remote.map(message=>message.id));
      this.data.outbox.push(...stored.outbox.filter(item=>!ids.has(item.message.id)&&!sent.has(item.message.id)));
      await this.store.write(this.key(),this.data);
    });
  }
  snapshot(): WebState {
    const messages = this.mode==='local' || this.auth.ready() ? mergeMessages(this.data.remote, this.data.outbox) : [];
    if (this.mode === 'local') messages.forEach(message => { message.status = 'local'; });
    return { mode: this.mode, configured: !!this.auth.clientId, profile: this.profile, device: this.device, messages, syncing: this.syncing,
      signingIn: this.signingIn, lastSync: this.data.lastSync, error: this.error, skipped: this.skipped, authReady: this.auth.ready(), online: navigator.onLine, pendingCount: this.data.outbox.length, driveFolderId: this.drive.rootId || null, storageBytes: this.mode === 'google' ? this.data.storageBytes ?? null : null, storageLimitBytes:this.data.storageLimitBytes??null,cleanupPolicy:this.data.cleanupPolicy };
  }
  private emit(): void { const state = this.snapshot(); for (const listener of this.listeners) listener(state); }
  async state(): Promise<WebState> { await this.ready; return this.snapshot(); }
  onState(callback: (state: WebState) => void): () => void { this.listeners.add(callback); return () => { this.listeners.delete(callback); }; }
  async configuration(): Promise<string> { await this.ready; return this.auth.clientId; }
  async configure(clientId: string): Promise<void> {
    if (this.mode === 'google' || this.signingIn || this.busy) throw new Error('Sign out before changing Google configuration.');
    clientId = clientId.trim();
    if (!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('Paste the Client ID from a Google Web application OAuth client.');
    await this.store.write('client-id', clientId); this.auth.clientId = clientId; this.emit();
    void this.auth.preload().catch(() => {});
  }
  connect(): Promise<WebState> {
    if (this.busy || this.syncing || this.signingIn) return Promise.reject(new Error('Wait for the current operation to finish.'));
    // The popup must open synchronously from the tap, before storage or network work.
    const login = this.auth.connect(this.profile?.email);
    this.signingIn = true; this.emit();
    return login.then(async profile => {
      this.data = empty(); this.staged.clear(); this.profile = profile; this.mode = 'google'; this.drive = this.makeDrive();
      await this.store.write('last-account', profile); await this.load(); this.error = null;
      return profile;
    }).then(async () => { this.signingIn = false; this.emit(); await this.sync(); return this.snapshot(); })
      .catch(error => { this.signingIn = false; this.emit(); throw error; });
  }
  cancelLogin(): void { this.auth.cancel(); }
  async setStorageLimit(bytes:number|null):Promise<void> {
    await this.ready;
    if(this.mode!=='google' || !this.auth.ready() || !navigator.onLine)throw new Error('Connect Google and the internet to change the limit.');
    await this.exclusive(async()=>{
      this.busy=true;
      try{await this.drive.setStorageLimit(bytes);this.data.storageLimitBytes=bytes;await this.updateUsage(true);await this.persist();}
      finally{this.busy=false;this.emit();}
    });
  }
  async folderUrl():Promise<string> {
    if(this.mode!=='google' || !this.auth.ready())throw new Error('Connect Google to open your riilay folder.');
    const root=await this.drive.root();if(!root)throw new Error('Your riilay folder is unavailable.');
    return `https://drive.google.com/drive/folders/${root}`;
  }
  async setCleanupPolicy(policy:CleanupPolicy):Promise<void> {
    await this.ready;
    if(this.mode!=='google'||!this.auth.ready()||!navigator.onLine)throw new Error('Connect Google and the internet to change cleanup settings.');
    await this.exclusive(async()=>{this.busy=true;try{await saveCleanupPolicy(this.drive,policy);this.data.cleanupPolicy=policy;await this.persist();}finally{this.busy=false;this.emit();}});
    // Apply expiry on the next refresh, including already-old transfers.
    await this.sync();
  }
  async deleteTransfer(messageId:string,fileId:string|undefined,expectedMode:'trash'|'permanent'):Promise<void> {
    await this.ready;
    if(this.mode!=='google'||!this.auth.ready()||!navigator.onLine)throw new Error('Connect Google and the internet to delete a transfer.');
    await this.exclusive(async()=>{this.busy=true;try{
      if(this.data.outbox.some(item=>item.message.id===messageId))throw new Error('Wait for this upload to finish before deleting it.');
      const result=await deleteTransfer(this.drive,{messageId,fileId,expectedMode});
      if(result.message){this.data.cache[result.manifestId]=result.message;this.data.remote=this.data.remote.map(message=>message.id===messageId?result.message!:message);}
      else{delete this.data.cache[result.manifestId];this.data.remote=this.data.remote.filter(message=>message.id!==messageId);}
      await this.updateUsage(true);await this.persist();
    }finally{this.busy=false;this.emit();}});
  }
  private async cleanup(requiredBytes=0,transferBytes=requiredBytes,excludeIds:string[]=[]):Promise<void> {
    const result=await cleanupTransfers(this.drive,{requiredBytes,transferBytes,excludeIds:[...excludeIds,...this.data.outbox.map(item=>item.message.id)]});
    this.data.cleanupPolicy=result.policy;
    for(const removed of result.removed){delete this.data.cache[removed.manifestId];this.data.remote=this.data.remote.filter(message=>message.id!==removed.messageId);}
    if(result.removed.length){await this.updateUsage(true);await this.persist();this.emit();}
  }
  async disconnect(revoke=false): Promise<void> {
    await this.exclusive(async()=>{
      if (this.signingIn) throw new Error('Wait for sign-in to finish.');
      this.busy=true;
      try{if(revoke)await this.auth.revoke();else await this.auth.logout();await this.store.clearAccounts();this.heicPreviews.clear();this.profile=null;this.mode='disconnected';this.data=empty();this.staged.clear();this.error=null;this.drive=this.makeDrive();}
      finally{this.busy=false;this.emit();}
    });
  }
  async localMode(): Promise<void> {
    await this.ready;
    if (this.mode === 'google' || this.signingIn || this.busy) throw new Error('Sign out before opening the demo.');
    this.mode = 'local'; this.profile = null; this.error = null; await this.load(); this.emit();
  }
  async draft(): Promise<{ text: string; target: Target; attachments: Attachment[] }> {
    await this.ready;
    const saved = await this.store.read<DraftData>(this.draftKey(), { text: '', target: 'all', stagedIds: [] });
    return { text: saved.text, target: 'all', attachments: saved.stagedIds.flatMap(id => { const file = this.staged.get(id); return file ? [{ id: file.id, name: file.name, size: file.size, mimeType: file.mimeType }] : []; }) };
  }
  async saveDraft(draft: DraftData): Promise<void> {
    if (this.mode === 'disconnected') return;
    await this.store.write(this.draftKey(), draft);
  }
  async stageFile(file: File): Promise<Attachment> {
    if (this.mode === 'disconnected') throw new Error('Connect Google or open the demo first.');
    if (!Number.isSafeInteger(file.size)||file.size<0||file.size>MAX_FILE_BYTES) throw new Error('Google Drive supports files up to 5 TB.');
    const id = crypto.randomUUID();
    const storageKey=`${this.key()}-file-${id}`;
    const staged: UploadFile = { id, name: safeName(file.name), size: file.size, mimeType: /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream', storageKey };
    await this.store.saveFile(storageKey,file);
    try{await this.store.write(this.stageKey(id), staged);}catch(error){await this.store.deleteFile(storageKey).catch(()=>{});throw error;}this.staged.set(id, staged);
    return { id, name: staged.name, size: staged.size, mimeType: staged.mimeType };
  }
  async unstage(id: string): Promise<void> { const file=this.staged.get(id);await this.store.batch({}, [this.stageKey(id)]);this.staged.delete(id);if(file?.storageKey)await this.store.deleteFile(file.storageKey); }
  private async exclusive<T>(action: () => Promise<T>, refreshing=false): Promise<T> {
    const run = async () => {
      // Read current account data inside the cross-tab lock before modifying it.
      await this.storageLock(async()=>{this.data = await this.store.read(this.key(), empty());this.recoverInterrupted();});
      return action();
    };
    const locked=()=>navigator.locks?navigator.locks.request('relay-web-account',{},run):run();
    if(refreshing)return locked();
    const account=this.key();
    const job=this.actionTail.then(async()=>{
      await this.refreshTask;
      if(account!==this.key() || this.mode==='disconnected')throw new Error('Your account changed. Sign in again before continuing.');
      return locked();
    });
    this.actionTail=job.then(()=>undefined,()=>undefined);
    return job;
  }
  async send(input: DraftData): Promise<{ accepted: boolean }> {
    if (this.mode === 'disconnected') throw new Error('Connect Google or open the demo first.');
    const draft = validateDraft(input); draft.target = 'all';
    const files = draft.stagedIds.map(id => { const file = this.staged.get(id); if (!file) throw new Error('An attachment is missing. Add it again.'); return { ...file }; });
    const account=this.key();
    const accepted=await this.storageLock(async () => {
      if(account!==this.key()||this.mode==='disconnected')throw new Error('Your account changed. Sign in again before sending.');
        const message: RecordMessage = { version: 1, id: crypto.randomUUID(), createdAt: new Date().toISOString(), text: draft.text, target: draft.target,
          sender: { deviceId: this.device.id, name: this.device.name, platform: this.device.platform }, attachments: files.map(file => ({ id: 'local_' + file.id, name: file.name, size: file.size, mimeType: file.mimeType })) };
        const item: Pending = { message, files, status: 'queued', progress: 0 };
        const stored=await this.store.read(this.key(),empty());
        const saved = { ...stored, outbox: [...stored.outbox, item] };
        // Publish only after commit: a focus-triggered refresh can emit state
        // during this await, and must not label an unsaved message as saved.
        await this.store.batch({ [this.key()]: saved, [this.draftKey()]: { text: '', target: draft.target, stagedIds: [] } }, draft.stagedIds.map(id => this.stageKey(id)));
        this.data.outbox.push(item);
        for (const id of draft.stagedIds) this.staged.delete(id);
        this.emit();
        return { accepted: true };
    });
    this.startUploads();return accepted;
  }
  private startUploads():void {
    if(this.uploadTask||this.mode!=='google'||!this.auth.ready()||!navigator.onLine)return;
    const task=this.exclusive(async()=>{this.busy=true;try{
      while(this.mode==='google'&&this.auth.ready()&&navigator.onLine){const item=this.data.outbox.find(item=>item.status==='queued');if(!item)break;await this.deliver(item);}
    }finally{this.busy=false;this.emit();}});
    this.uploadTask=task;
    let completed=false;void task.then(()=>{completed=true;},error=>{this.error=(error as Error).message;this.emit();}).finally(()=>{if(this.uploadTask===task)this.uploadTask=undefined;if(completed&&this.data.outbox.some(item=>item.status==='queued'))this.startUploads();});
  }
  private async deliver(item: Pending): Promise<void> {
    try {
      item.status = 'uploading'; item.error = undefined; this.emit();
      const root = await this.drive.root();
      if (!root) throw new Error('Your Drive folder is unavailable.');
      if (!item.manifestId) {
        const ids = await this.drive.ids(item.files.length + 1); item.manifestId = ids.pop()!;
        item.files.forEach((file, index) => { file.driveId = ids[index]; item.message.attachments[index].id = ids[index]; });
      }
      this.data.storageLimitBytes=await this.drive.storageLimit();
      // Expiry runs even when no folder limit is set.
      await this.cleanup();
      if(this.data.storageLimitBytes!==null){
        // Fresh usage and remaining bytes also make interrupted-send retries safe.
        const used=await this.drive.folderUsage(true);this.data.storageBytes=used;
        const committed=await this.drive.metadata(item.manifestId);
        let remaining=committed?0:new TextEncoder().encode(JSON.stringify(item.message)).byteLength;
        if(!committed)for(const file of item.files){const existing=file.driveId?await this.drive.metadata(file.driveId):null;remaining+=Math.max(0,file.size-Number(existing?.size||0));}
        if(used+remaining>this.data.storageLimitBytes){
          await this.cleanup(remaining,new TextEncoder().encode(JSON.stringify(item.message)).byteLength+item.files.reduce((sum,file)=>sum+file.size,0),[item.message.id]);
          this.data.storageBytes=await this.drive.folderUsage(true);
          if(this.data.storageBytes+remaining>this.data.storageLimitBytes)throw new Error('This transfer would exceed your riilay storage limit. Increase it in Settings or remove files from Drive.');
        }
      }
      await this.persist();
      const total = item.files.reduce((sum, file) => sum + file.size, 0); let completed = 0;
      for (const file of item.files) {
        await this.drive.upload(file, root, item.message.id, bytes => { item.progress = total ? Math.round((completed + bytes)/total*95) : 50; this.emit(); }, () => this.persist());
        completed += file.size;
      }
      await this.drive.commit(item.message, item.manifestId, root);
      this.data.remote.push(item.message); this.data.cache[item.manifestId] = item.message;
      this.data.outbox = this.data.outbox.filter(pending => pending !== item); this.data.lastSync = new Date().toISOString();
      await this.updateUsage(true); await this.persist();
      for(const file of item.files)if(file.storageKey)await this.store.deleteFile(file.storageKey).catch(()=>{});
    } catch (error) {
      item.status = 'failed'; item.error = (error as Error).message;
      if (error instanceof DriveError && error.status === 401) this.auth.clear();
      // If saving the failure fails, the previously persisted outbox still permits recovery.
      try { await this.persist(); } catch { this.error = 'Local storage could not update. Reopen riilay to recover the saved upload.'; }
    }
    this.emit();
  }
  async retry(id: string): Promise<void> {
    if (this.mode !== 'google' || !this.auth.ready()) throw new Error('Reconnect Google before retrying.');
    if (!navigator.onLine) throw new Error('Connect to the internet before retrying.');
    await this.exclusive(async () => {
      const item = this.data.outbox.find(item => item.message.id === id);
      if (!item) throw new Error('This upload is no longer pending. Refresh your history.');
      item.status='queued';item.error=undefined;await this.persist();this.emit();
    });
    this.startUploads();
  }
  private async updateUsage(force = false): Promise<void> {
    try { this.data.storageBytes = await this.drive.folderUsage(force); }
    catch { /* Keep cached usage; a statistics failure does not fail transfers. */ }
  }
  sync(): Promise<void> {
    if(this.refreshTask)return this.refreshTask;
    const task=this.refresh();this.refreshTask=task;
    void task.finally(()=>{if(this.refreshTask===task)this.refreshTask=undefined;}).catch(()=>{});
    return task;
  }
  private async refresh(): Promise<void> {
    await this.ready;
    if (this.mode === 'google' && !this.auth.ready() && navigator.onLine) {
      try {
        const restored = await this.auth.restore();
        if (restored && restored.id !== this.profile?.id) {
          this.profile = restored; await this.store.write('last-account', restored);
          this.staged.clear(); await this.load(); this.drive = this.makeDrive();
        }
      } catch { /* Retry on the next refresh; drafts remain durable. */ }
    }
    if (this.mode !== 'google' || !this.auth.ready() || !navigator.onLine || this.busy || this.syncing || this.signingIn) { this.emit(); return; }
    try {
      await this.exclusive(async () => {
        this.syncing = true; this.error = null; this.emit();
        try {
          await this.drive.root();
          this.data.storageLimitBytes=await this.drive.storageLimit();
          await this.cleanup();
          const result = await this.drive.messages(this.data.cache);
          this.data.remote = result.records; this.data.cache = result.cache; this.skipped = result.skipped; this.data.lastSync = new Date().toISOString();
          const committed = new Set(result.records.map(message => message.id));
          this.data.outbox = this.data.outbox.filter(item => !committed.has(item.message.id));
          await this.updateUsage(); await this.persist();
        } finally { this.syncing = false; this.emit(); }
      },true);
    } catch (error) { this.error = (error as Error).message; if (error instanceof DriveError && error.status === 401) this.auth.clear(); this.emit(); }
    this.startUploads();
  }
  foreground(): void { if (document.visibilityState === 'visible') void this.sync(); }
  attachment(id: string): Attachment {
    const file = this.snapshot().messages.flatMap(message => message.attachments).find(file => file.id === id);
    if (!file) throw new Error('The attachment was not found.'); return file;
  }
  async fileBlob(id: string, limit = MAX_BUFFERED_DOWNLOAD): Promise<Blob> {
    const attachment = this.attachment(id);
    if (attachment.size > limit) throw new Error('This file is too large for this phone action. Open it in Drive.');
    const pendingFile = this.data.outbox.flatMap(item => item.files).find(file => file.driveId === id || 'local_' + file.id === id);
    const blob = pendingFile?.storageKey?await this.store.fileSlice(pendingFile.storageKey,0,attachment.size):pendingFile?.blob || await this.drive.blob(id, attachment.mimeType, limit);
    if (blob.size !== attachment.size) throw new Error('The download was incomplete. Please retry.');
    return blob.type === attachment.mimeType ? blob : new Blob([blob], { type: attachment.mimeType });
  }
  private heicPng(file:Attachment):Promise<Blob>{
    const key=`${this.key()}:${file.id}:${file.size}`;
    const saved=this.heicPreviews.get(key);if(saved)return saved;
    const job=(async()=>{const blob=await this.fileBlob(file.id,20*1024**2);const {heicToPng}=await import('./heic-preview');return heicToPng(blob);})();
    this.heicPreviews.set(key,job);
    while(this.heicPreviews.size>4)this.heicPreviews.delete(this.heicPreviews.keys().next().value!);
    void job.then(blob=>{if(blob.size>16*1024**2&&this.heicPreviews.get(key)===job)this.heicPreviews.delete(key);},()=>{if(this.heicPreviews.get(key)===job)this.heicPreviews.delete(key);});
    return job;
  }
  async preview(id: string): Promise<string|null> {
    const file = this.attachment(id);
    if(isHeicImage(file))return URL.createObjectURL(await this.heicPng(file));
    const video=['video/mp4','video/webm','video/quicktime','video/ogg','video/x-m4v'].includes(file.mimeType);
    if (!video&&!['image/png','image/jpeg','image/gif','image/webp','image/avif'].includes(file.mimeType)) return null;
    if(video&&file.size>64*1024**2)throw new Error('Open this larger video in Drive or download it to play.');
    return URL.createObjectURL(await this.fileBlob(id, (video?64:20)*1024**2));
  }
  async download(id: string): Promise<string|null> {
    const file = this.attachment(id);
    if(file.size>MAX_BUFFERED_DOWNLOAD){if(!this.data.remote.some(message=>message.attachments.some(attachment=>attachment.id===id)))throw new Error('Wait for this upload to finish before opening the file in Drive.');window.open(`https://drive.google.com/file/d/${encodeURIComponent(file.id)}/view`,'_blank','noopener');return null;}
    const blob = await this.fileBlob(id);
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return file.name;
  }
  copyText(text: string): Promise<void> { if (!navigator.clipboard) return Promise.reject(new Error('Copy requires HTTPS. Select the text to copy, or use Share.')); return navigator.clipboard.writeText(text); }
  copyImage(id: string): Promise<void> {
    if (!navigator.clipboard?.write || !window.ClipboardItem) return Promise.reject(new Error('This browser cannot copy images. Use Save / share instead.'));
    const file=this.attachment(id);
    const png = isHeicImage(file)?this.heicPng(file):this.fileBlob(id, 20*1024**2).then(async blob => {
      const bitmap = await createImageBitmap(blob);
      try {
        if (bitmap.width * bitmap.height > 40000000) throw new Error('This image is too large to copy. Use Save / share.');
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height; canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('This image could not be copied.')), 'image/png'));
      } finally { bitmap.close(); }
    });
    // Pass the promise immediately to preserve Safari clipboard activation.
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  }
}
export const relay = new WebRelay();
