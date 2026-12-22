export type Channel = 'all' | 'photos' | 'files' | 'notes';
export type Target = 'all' | 'iphone' | 'windows';
export interface Attachment { id: string; name: string; size: number; mimeType: string }
export interface Message { version: 1; id: string; text: string; createdAt: string; sender: { deviceId: string; name: string; platform: 'windows'|'iphone'; os?: 'macos' }; target: Target; attachments: Attachment[]; status: 'sent'|'local'|'queued'|'uploading'|'failed'; error?: string; progress?: number }
export interface AppState { mode: 'disconnected'|'google'|'local'; configured: boolean; profile: { id:string; name:string; email:string; picture?:string }|null; device:{ id:string; name:string; os?: 'windows'|'macos' }; messages: Message[]; syncing: boolean; signingIn: boolean; lastSync:string|null; error:string|null; skipped:number; storageBytes:number|null;cleanupPolicy?:{makeRoom:boolean;maxAgeSeconds:number|null;deletionMode?:'trash'|'permanent'} }
export interface RelayBridge {
  state():Promise<AppState>; importCredentials():Promise<AppState|null>; connect():Promise<AppState>; cancelLogin():Promise<void>; disconnect():Promise<AppState>; localMode():Promise<AppState>;
  pickFiles():Promise<Attachment[]>; stageFile(file:File):Promise<Attachment>; unstage(id:string):Promise<void>;
  send(draft:{text:string;target:Target;stagedIds:string[]}):Promise<{accepted:boolean}>; retry(id:string):Promise<AppState>; sync():Promise<AppState>;
  activity?():Promise<void>;
  deleteTransfer?(messageId:string,fileId:string|undefined,mode:'trash'|'permanent'):Promise<void>;
  openUrl(url:string):Promise<void>;
  linkPreview?(url:string):Promise<import('./LinkPreview').LinkPreviewData>;
  share(data:{text?:string;fileId?:string}):Promise<void>;
  preview(id:string):Promise<string|null>; download(id:string):Promise<{name:string}|null>; copyText(text:string):Promise<void>; copyImage(id:string):Promise<void>; openLink(name:string):Promise<void>;
  window(action:'minimize'|'maximize'|'close'):Promise<void>; onState(callback:(state:AppState)=>void):()=>void;
}
declare global { interface Window { relay?:RelayBridge } }
