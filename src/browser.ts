import type { AppState, Attachment, RelayBridge } from './types';
import {MAX_FILE_BYTES} from '../desktop/contracts.mjs';
// A local, in-memory preview adapter. The future iPhone Google adapter uses the same interface.
const initial:AppState = { mode:'disconnected',configured:false,profile:null,device:{id:'browser-preview',name:'Browser preview'},messages:[],syncing:false,signingIn:false,lastSync:null,error:null,skipped:0, storageBytes:null };
let state = structuredClone(initial);
const listeners = new Set<(value:AppState)=>void>();
const staged = new Map<string,File>(); const files = new Map<string,File>();
const emit = () => { for (const listener of listeners) listener(structuredClone(state)); };
const desktopOnly = async ():Promise<never> => { throw new Error('Open the Windows app to connect Google. This browser preview is local only.'); };
export const browserBridge:RelayBridge = {
  state:async () => structuredClone(state), importCredentials:desktopOnly,connect:desktopOnly,cancelLogin:async () => {},
  disconnect:async () => { state.mode='disconnected';emit();return structuredClone(state); },
  localMode:async () => {state.mode='local';emit();return structuredClone(state);},pickFiles:async () => [],
  stageFile:async file => { if (file.size > MAX_FILE_BYTES) throw new Error('Google Drive supports files up to 5 TB.'); const id=crypto.randomUUID(); staged.set(id,file); return {id,name:file.name,size:file.size,mimeType:file.type||'application/octet-stream'}; },
  unstage:async id => {staged.delete(id);},
  send:async draft => {
    if (state.mode !== 'local') throw new Error('Enter the local sandbox first.');
    const attachments:Attachment[] = draft.stagedIds.map(id => { const file=staged.get(id); if (!file) throw new Error('Missing attachment.'); files.set(id,file); staged.delete(id);return {id,name:file.name,size:file.size,mimeType:file.type||'application/octet-stream'}; });
    state.messages.push({version:1,id:crypto.randomUUID(),text:draft.text,target:draft.target,createdAt:new Date().toISOString(),sender:{deviceId:state.device.id,name:state.device.name,platform:'windows'},attachments,status:'local'});emit();return {accepted:true};
  }, retry:desktopOnly,sync:async () => structuredClone(state),
  preview:async id => { const file=files.get(id);return file&&(file.type.startsWith('image/')||file.type.startsWith('video/'))?URL.createObjectURL(file):null; },
  download:async id => {const file=files.get(id);if (!file) throw new Error('File unavailable.');const url=URL.createObjectURL(file);const anchor=document.createElement('a');anchor.href=url;anchor.download=file.name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return {name:file.name};},
  copyText:async text => navigator.clipboard.writeText(text),copyImage:async id => {const file=files.get(id);if (!file) throw new Error('Image unavailable.');const bitmap=await createImageBitmap(file);const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d')!.drawImage(bitmap,0,0);const blob=await new Promise<Blob>(resolve=>canvas.toBlob(value=>resolve(value!),'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);},
  openUrl:async value => {const url=new URL(value);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new Error('Only web links can be opened.');window.open(url.href,'_blank','noopener,noreferrer');},
  share:async data => {if(!navigator.share)throw new Error('Sharing is not available in this browser. Use Copy or Download.');if(data.fileId){const file=files.get(data.fileId);if(!file)throw new Error('File unavailable.');await navigator.share({files:[file]});}else await navigator.share({text:data.text||''});},
  openLink:desktopOnly,window:async () => {},onState:callback => {listeners.add(callback);return ()=>{listeners.delete(callback);};}
};
