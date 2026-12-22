import {PointerMenu} from '../web/PointerMenu';
import {InlineVideo} from './InlineVideo';
import {RecentFileSearch} from './RecentFileSearch';
import {DeleteConfirmation} from './DeleteConfirmation';
import {ConnectionStatus} from './ConnectionStatus';
import {RecentFileIcon} from './RecentFileIcon';
import { LinkPreviewSettings, clearLinkPreviewCache } from './LinkPreview';
import { BrandIcon, BrandWordmark } from './Brand';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, ArrowDown, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Check, CheckCheck, ChevronDown, ChevronRight, Cloud, CloudCheck, Copy, FileText, Image, Info, Laptop, LoaderCircle, LogOut, Maximize2, MessageSquare, Minus, MoreHorizontal, PanelRight, Paperclip, Plus, RefreshCw, Search, Send, Settings, ShieldCheck, Smartphone, Share2, UploadCloud, X } from 'lucide-react';
import type { AppState, Attachment, Message, Target } from './types';
import { browserBridge } from './browser';
import { StorageUsage } from './StorageUsage';
import { useChatScroll } from './useChatScroll';
import { useMessageHistory } from './useMessageHistory';
import { DesktopToolbar } from './DesktopToolbar';
import { DesktopNavigation } from './DesktopNavigation';
import { useMessageMotion } from '../web/useMessageMotion';
import { Aurora, DevicePresence, ThemeButton, TransferText, dayLabel, useRelayTheme } from './Design';
const api = window.relay ?? browserBridge;
const desktop = !!window.relay;
const previewRecent=(id:string)=>api.preview(id);
const initial:AppState = {mode:'disconnected',configured:false,profile:null,device:{id:'',name:'My Windows laptop'},messages:[],syncing:false,signingIn:false,lastSync:null,error:null,skipped:0,storageBytes:null};
const formatSize = (size:number) => size < 1024 ? `${size} B` : size < 1024**2 ? `${(size/1024).toFixed(1)} KB` : size < 1024**3 ? `${(size/1024**2).toFixed(1)} MB` : `${(size/1024**3).toFixed(1)} GB`;
const time = (value:string) => new Date(value).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const date = (value:string) => new Date(value).toLocaleDateString([],{month:'long',day:'numeric',year:'numeric'});
const grouped = (messages:Message[],index:number) => index>0 && messages[index-1].sender.deviceId===messages[index].sender.deviceId && date(messages[index-1].createdAt)===date(messages[index].createdAt) && Math.abs(Date.parse(messages[index].createdAt)-Date.parse(messages[index-1].createdAt))<5*60_000;
const initials = (name:string) => name.split(/[ @]/).filter(Boolean).slice(0,2).map(word=>word[0]).join('').toUpperCase();
function GoogleIcon() { return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 2.9-4.4 2.9-7.6Z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.2l-3.3-2.6c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3v2.7A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 14.1a6 6 0 0 1 0-4.2V7.2H3a10 10 0 0 0 0 9.6l3.4-2.7Z"/><path fill="#EA4335" d="M12 5.8c1.5 0 2.8.5 3.8 1.5l2.9-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.2l3.4 2.7A5.9 5.9 0 0 1 12 5.8Z"/></svg>; }
function Thumbnail({file,onOpen}:{file:Attachment;onOpen:(url:string)=>void}) {
  const [url,setUrl]=useState<string|null>(null);
  useEffect(()=>{let active=true;let preview:string|null=null;api.preview(file.id).then(value=>{preview=value;if(active)setUrl(value);}).catch(()=>{});return()=>{active=false;if(preview?.startsWith('blob:'))URL.revokeObjectURL(preview);};},[file.id]);
  if (!url) return <div className="image-placeholder"><Image size={28}/><span>{file.name}</span><small>Download to view this image</small></div>;
  return <button className="image-preview" title={`View ${file.name}`} onClick={()=>onOpen(url)}><img src={url} alt={file.name} onError={()=>setUrl(null)}/></button>;
}
export default function App() {
  const [state,setState]=useState<AppState>(initial);
  useEffect(()=>{clearLinkPreviewCache();},[state.profile?.id,state.mode]);
  const [loaded,setLoaded]=useState(false);
  const isMac=state.device.os==='macos';
  const {theme,dark,setTheme}=useRelayTheme();
  const [wide,setWide]=useState(()=>matchMedia('(min-width:900px)').matches);
  useEffect(()=>{const media=matchMedia('(min-width:900px)');const update=()=>setWide(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  const [query,setQuery]=useState('');
  const [recentQuery,setRecentQuery]=useState('');
  const [searching,setSearching]=useState(false);
  useEffect(()=>{if(searching)search.current?.focus();},[searching]);
  const motion=useMessageMotion(state.messages,state.mode+':'+(state.profile?.id||''),loaded,query);
  useEffect(()=>{document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#141413':'#f7f5f0');},[dark]);
  const [text,setText]=useState('');const target:Target='all';const [attachments,setAttachments]=useState<Attachment[]>([]);
  const [sending,setSending]=useState(false);const [staging,setStaging]=useState(false);const [settings,setSettings]=useState(false);
  const [toast,setToast]=useState('');const [dragging,setDragging]=useState(false);const [lightbox,setLightbox]=useState<string|null>(null);
  const [deleting,setDeleting]=useState<{message:Message;file?:Attachment;mode:'trash'|'permanent'}|null>(null);
  const [menu,setMenu]=useState<{x:number;y:number;message:Message;file?:Attachment}|null>(null);
  const topStack=useRef<HTMLDivElement>(null);const footer=useRef<HTMLDivElement>(null);const composer=useRef<HTMLTextAreaElement>(null);const search=useRef<HTMLInputElement>(null);const feed=useRef<HTMLDivElement>(null);const fileInput=useRef<HTMLInputElement>(null);const dragDepth=useRef(0);
  const visible=useMessageHistory(state.messages,state.mode+':'+(state.profile?.id||''),query,feed);
  const {scrollToBottom,jumpToBottom,showJumpToBottom,hasNewMessages}=useChatScroll(feed,state.mode+':'+(state.profile?.id||'')+':'+(state.messages.at(-1)?.id||''));
  useEffect(()=>{const top=topStack.current,bottom=footer.current;if(!top||!bottom)return;let frame=0;const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const parent=bottom.closest<HTMLElement>('.chat');if(!parent)return;for(const [name,height] of [['--composer-size',bottom.getBoundingClientRect().height],['--header-size',top.getBoundingClientRect().height]] as const){const value=`${height}px`;if(parent.style.getPropertyValue(name)!==value)parent.style.setProperty(name,value);}});};const observer=new ResizeObserver(update);observer.observe(top);observer.observe(bottom);update();return()=>{observer.disconnect();cancelAnimationFrame(frame);};},[]);
  const closeMenu=useCallback(()=>setMenu(null),[]);
  const notify=useCallback((message:string)=>setToast(message),[]);
  const run=useCallback(async<T,>(operation:()=>Promise<T>,success?:string):Promise<T|undefined>=>{try {const value=await operation();if(success)notify(success);return value;}catch(error){notify(error instanceof Error?error.message:'Something went wrong.');return undefined;}},[notify]);
  useEffect(()=>{api.state().then(value=>{setState(value);setLoaded(true);}).catch(error=>notify(error.message));return api.onState(setState);},[notify]);
  useEffect(()=>{
    if (!api.activity) return;
    let last = 0;
    const activity = () => { if (Date.now()-last >= 1000) { last=Date.now(); void api.activity!().catch(()=>{}); } };
    for (const event of ['pointerdown','pointermove','keydown','wheel','scroll']) document.addEventListener(event,activity,{passive:true,capture:true});
    return () => { for (const event of ['pointerdown','pointermove','keydown','wheel','scroll']) document.removeEventListener(event,activity,true); };
  },[]);
  useEffect(()=>{if(!toast)return;const timeout=setTimeout(()=>setToast(''),1600);return()=>clearTimeout(timeout);},[toast]);
  useEffect(()=>{const keys=(event:KeyboardEvent)=>{if(event.key==='Escape'){setMenu(null);setLightbox(null);setSettings(false);}if((event.ctrlKey||event.metaKey)&&event.key==='k'){event.preventDefault();setSearching(true);search.current?.focus();}};window.addEventListener('keydown',keys);return()=>window.removeEventListener('keydown',keys);},[]);
  useEffect(()=>{if(composer.current){composer.current.style.height='auto';composer.current.style.height=`${Math.min(composer.current.scrollHeight,150)}px`;}},[text]);
  const account=state.profile?.name|| (state.mode==='local'?'Local sandbox':'Your account');
  useEffect(()=>{if(!deleting)return;const workspace=document.querySelector<HTMLElement>('.workspace');if(workspace)workspace.inert=true;return()=>{if(workspace)workspace.inert=false;};},[deleting]);
  const disabled=!loaded||state.mode==='disconnected'||staging||state.signingIn;
  async function stage(files:File[]) {
    if(disabled)return;
    if(files.length+attachments.length>20){notify('Attach up to 20 files at a time.');return;}
    setStaging(true);const added:Attachment[]=[];
    try {for(const file of files)added.push(await api.stageFile(file));const next=[...attachments,...added];setAttachments(next);}
    catch(error){for(const file of added)await api.unstage(file.id);notify((error as Error).message);}
    finally{setStaging(false);requestAnimationFrame(()=>composer.current?.focus());}
  }
  async function pickFiles() {
    if(disabled)return;
    if(!desktop){fileInput.current?.click();return;}
    setStaging(true);
    try {const files=await api.pickFiles();if(files.length+attachments.length>20){for(const file of files)await api.unstage(file.id);notify('Attach up to 20 files at a time.');}else setAttachments(previous=>[...previous,...files]);}
    catch(error){notify((error as Error).message);}finally{setStaging(false);requestAnimationFrame(()=>composer.current?.focus());}
  }
  async function send() {
    if(disabled||sending||(!text.trim()&&!attachments.length))return;
    scrollToBottom();setSending(true);
    const submittedText=text,submittedIds=attachments.map(file=>file.id);
    const result=await run(()=>api.send({text:submittedText,target,stagedIds:submittedIds}));
    if(result?.accepted){setText(current=>current===submittedText?'':current);setAttachments(current=>current.filter(file=>!submittedIds.includes(file.id)));scrollToBottom();composer.current?.focus();}
    setSending(false);
  }
  async function connect() {if(!state.configured){setSettings(true);return;}await run(()=>api.connect());}
  async function download(id:string) {const result=await run(()=>api.download(id));if(result)notify(`Downloaded ${result.name}`);setMenu(null);}
  async function share(text?:string,file?:Attachment){await run(()=>api.share({text,fileId:file?.id}));}
  function openMenu(event:React.MouseEvent,message:Message,file?:Attachment){event.preventDefault();event.stopPropagation();setMenu({x:Math.max(8,Math.min(event.clientX,window.innerWidth-230)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-190)),message,file});}
  const cloudLabel=state.mode==='google'?(state.syncing?'Refreshing your space':state.error?'Sync needs attention':'Connected to Google Drive'):state.mode==='local'?'Local sandbox · no cloud sync':'Connect Google to sync';
  const recentFiles=useMemo(()=>{const seen=new Set<string>();return [...state.messages].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).flatMap(message=>message.attachments.map(file=>({message,file}))).filter(({file})=>{if(seen.has(file.id))return false;seen.add(file.id);return true;}).filter(({file})=>file.name.toLocaleLowerCase().includes(recentQuery.trim().toLocaleLowerCase())).slice(0,20);},[state.messages,recentQuery]);
  const navigation=<DesktopNavigation state={state} status={cloudLabel} compact={!wide} searching={searching} query={query} search={setSearching} changeQuery={setQuery} input={search} refresh={()=>{void run(()=>api.sync());}} settings={()=>setSettings(true)} busy={sending}>{wide&&<aside className="settings-section settings-recent sidebar-recent" aria-label="Recent files"><div className="recent-heading"><h3>Recent files</h3><span>{recentFiles.length}</span></div><RecentFileSearch query={recentQuery} change={setRecentQuery}/><div className="recent-list">{recentFiles.length?recentFiles.map(({message,file})=><button className="recent-file" key={file.id} onClick={event=>openMenu(event,message,file)} aria-label={`Open recent file ${file.name}`}><RecentFileIcon key={`${state.mode}:${state.profile?.id}:${file.id}`} file={file} preview={previewRecent}/><div><strong>{file.name}</strong><small>{formatSize(file.size)} · {dayLabel(message.createdAt)}</small></div></button>):<p className="recent-empty">{recentQuery?'No files match this name.':'Files and photos you send or receive will appear here.'}</p>}</div></aside>}</DesktopNavigation>;
  return <div className={`app-shell ${isMac?'macos':''}`}>
    <div className="titlebar"><div className="title-brand"><BrandIcon size={18}/><span>riilay</span></div><span className="title-center">Your transfer space</span><div className="window-controls">{desktop&&!isMac?<><button aria-label="Minimize" onClick={()=>api.window('minimize')}><Minus size={14}/></button><button aria-label="Maximize" onClick={()=>api.window('maximize')}><Maximize2 size={12}/></button><button className="close-window" aria-label="Close window" onClick={()=>api.window('close')}><X size={16}/></button></>:desktop?null:<span className="preview-label">DESKTOP APP PREVIEW</span>}</div></div>
    <Aurora/>
    <div className="workspace web-shell" onDragEnter={event=>{if(!disabled&&event.dataTransfer.types.includes('Files')){event.preventDefault();dragDepth.current++;setDragging(true);}}} onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}} onDragLeave={event=>{if(event.dataTransfer.types.includes('Files')&&--dragDepth.current<=0){dragDepth.current=0;setDragging(false);}}} onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();dragDepth.current=0;setDragging(false);void stage(Array.from(event.dataTransfer.files));}}}>
      {wide&&navigation}
      <main className="chat"><div className="top-stack" ref={topStack}>{!wide&&navigation}

        {state.mode==='local'&&<div className="sandbox-banner"><Info size={15}/><span>Local sandbox — these messages stay on this laptop.</span><button onClick={connect}>Connect Google <ArrowUpRight size={13}/></button></div>}
        {state.error&&<div className="error-banner"><Info size={16}/><span>{state.error}</span><button onClick={()=>run(()=>api.sync())}>Retry</button></div>}
        </div>
      {showJumpToBottom&&<button className="icon-button jump-to-bottom" aria-label="Jump to latest messages" title="Jump to latest messages" onClick={jumpToBottom}><ArrowDown size={21}/>{hasNewMessages&&<span className="new-badge">New</span>}</button>}
        <div className="message-feed" ref={feed}>
          <section className={`chat-intro ${state.messages.length ? 'intro-collapsed' : ''}`}><div className="intro-icon"><ArrowLeftRight size={38}/><span><ArrowLeftRight size={14}/></span></div><div className="eyebrow">YOUR PERSONAL CLOUD CHAT</div><h1>Welcome to your conversation.</h1><p>A thought, a photo, a file. Drop it here and take it with you.</p><div className="intro-pills"><span><ShieldCheck size={13}/> Your Google account</span><span><Laptop size={13}/><ArrowLeftRight size={11}/><Smartphone size={13}/> Built for your devices</span></div></section>
          {state.mode==='disconnected'&&<section className="connect-card"><div className="connect-card-symbol"><Cloud size={26}/></div><div><h2>One conversation. All your stuff.</h2><p>Connect Google to save text, photos, and files to Drive.<br/>They’ll be waiting when you open your other device.</p><div className="connect-actions"><button className="google-button" disabled={state.signingIn} onClick={connect}>{state.signingIn?<LoaderCircle size={18} className="spin"/>:<GoogleIcon/>}{state.signingIn?'Waiting for Google…':'Continue with Google'}</button><button className="text-button" onClick={()=>run(()=>api.localMode())}>Try the local sandbox <ChevronRight size={14}/></button></div><small>No extra hardware. No subscription.</small></div></section>}
          {state.mode!=='disconnected'&&!state.messages.length&&!query&&<div className="start-prompts"><button onClick={()=>composer.current?.focus()}><FileText size={19}/><div><strong>Leave yourself a note</strong><small>Links, ideas, or a quick thought</small></div><ChevronRight size={16}/></button><button onClick={pickFiles}><Paperclip size={19}/><div><strong>Drop in your first file</strong><small>A photo, document, or anything else</small></div><ChevronRight size={16}/></button></div>}
          {visible.map((message,index)=>{const newDay=index===0||date(message.createdAt)!==date(visible[index-1].createdAt);return <div key={message.id}>{newDay&&<div className="date-divider"><span>{dayLabel(message.createdAt)}</span></div>}
            <article className={`message ${motion.fresh.has(message.id)?'new-drop':''} ${motion.failed.has(message.id)?'new-failure':''} ${message.sender.deviceId===state.device.id?'own-message':''} ${message.status==='failed'?'failed-message':''} ${grouped(visible,index)?'grouped-message':''}`} onContextMenu={event=>openMenu(event,message)}>
              <div className="message-body">{message.text&&<DesktopToolbar text={message.text} download={download} share={share} notify={notify}/>}<div className="message-meta">{message.sender.deviceId===state.device.id&&<strong>You</strong>}<time dateTime={message.createdAt}>{time(message.createdAt)}</time></div>{message.text&&<TransferText text={message.text} open={url=>{void run(()=>api.openUrl(url));}}/>}
                {!!message.attachments.length&&<div className="message-attachments">{message.attachments.map(file=><div key={file.id} className={`attachment ${file.mimeType.startsWith('image/')?'photo-attachment':file.mimeType.startsWith('video/')?'video-attachment':'document-attachment'}`} onContextMenu={event=>openMenu(event,message,file)}>
                  <DesktopToolbar file={file} download={download} share={share} notify={notify}/>{file.mimeType.startsWith('image/')&&<Thumbnail file={file} onOpen={setLightbox}/>}{file.mimeType.startsWith('video/')&&<InlineVideo file={file} load={previewRecent} download={download}/>}
                  {!file.mimeType.startsWith('image/')&&!file.mimeType.startsWith('video/')&&<div className="file-row"><div className="file-symbol"><FileText size={22}/></div><div className="file-info"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></div></div>}
                </div>)}</div>}
                {message.status==='uploading'&&<div className="transfer-progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={message.progress||0}><i style={{transform:`scaleX(${(message.progress||0)/100})`}}/></div>}
                <div className={`delivery delivery-${message.status} ${message.status==='failed'?'delivery-error':''}`}>{message.status==='uploading'?<><LoaderCircle size={13} className="spin"/> Uploading · {message.progress||0}%</>:message.status==='failed'?<><Info size={13}/><span>{message.error}</span><button onClick={()=>run(()=>api.retry(message.id))}>Retry</button></>:message.status==='local'?<><Check size={13}/> Saved locally · sandbox</>:message.status==='queued'?<><Cloud size={13}/> Queued</>:<><CloudCheck size={13}/> Saved to Drive</>}</div>
              </div>
            </article></div>;})}
          {query&&!visible.length&&<div className="no-results"><Search size={28}/><h3>No transfers found</h3><p>Try a different word or filename.</p></div>}

        </div>
        <div className="composer-area" ref={footer}>
          <div className={`composer ${disabled?'composer-disabled':''}`}>
            {!!attachments.length&&<div className="staged-attachments">{attachments.map(file=><div className="staged-file" key={file.id}>{file.mimeType.startsWith('image/')?<Image size={20}/>:<FileText size={20}/>}<div><strong>{file.name}</strong><small>{formatSize(file.size)}</small></div><button title={`Remove ${file.name}`} aria-label={`Remove ${file.name}`} onClick={()=>run(async()=>{await api.unstage(file.id);setAttachments(previous=>previous.filter(item=>item.id!==file.id));})}><X size={14}/></button></div>)}</div>}
            <div className="composer-input-row"><button className="attach-button" title="Attach photos or files" aria-label="Attach photos or files" disabled={disabled} onClick={pickFiles}>{staging?<LoaderCircle size={20} className="spin"/>:<Plus size={21}/>}</button><textarea ref={composer} aria-label="Message" rows={1} maxLength={32000} disabled={disabled && !staging} placeholder={state.mode==='disconnected'?'Connect Google or try the sandbox to start':'Paste text, a link, or drop a file'} value={text} onChange={event=>setText(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send();}}} onPaste={event=>{const files=Array.from(event.clipboardData.files);if(files.length){event.preventDefault();void stage(files);}}}/><button className="send-button" aria-label="Send message" title="Send message" disabled={disabled||(!text.trim()&&!attachments.length)} onClick={send}>{sending?<LoaderCircle size={19} className="spin"/>:<Send size={19}/>}</button></div>
          </div></div>
      </main>
      
    </div>
    {dragging&&<div className="drop-overlay"><UploadCloud size={30}/><strong>Drop to attach</strong></div>}
    {deleting&&<DeleteConfirmation name={deleting.file?.name||deleting.message.text||'Message'} file={!!deleting.file} mode={deleting.mode} close={()=>setDeleting(null)} confirm={async()=>{await api.deleteTransfer!(deleting.message.id,deleting.file?.id,deleting.mode);setLightbox(null);notify(deleting.mode==='permanent'?'Permanently deleted':'Moved to Drive Trash');}}/>}
    {menu&&<PointerMenu point={menu} close={closeMenu}>{menu.file&&<div className="menu-file-details"><strong>{menu.file.name}</strong><small>{formatSize(menu.file.size)}</small></div>}{menu.message.text&&<button role="menuitem" onClick={()=>{void run(()=>api.copyText(menu.message.text),'Copied text');setMenu(null);}}><Copy size={16}/>Copy text</button>}{(menu.file||menu.message.attachments[0])&&(()=>{const file=menu.file||menu.message.attachments[0];return <>{file.mimeType.startsWith('image/')&&<button role="menuitem" onClick={()=>{void run(()=>api.copyImage(file.id),'Copied image');setMenu(null);}}><Image size={16}/>Copy image</button>}<button role="menuitem" onClick={()=>download(file.id)}><ArrowDownToLine size={16}/>Download {menu.file?'file':menu.message.attachments.length>1?'first file':'file'}</button></>;})()}{menu.message.status==='failed'&&<button role="menuitem" onClick={()=>{void run(()=>api.retry(menu.message.id));setMenu(null);}}><RefreshCw size={16}/>Retry upload</button>}{menu.message.status==='sent'&&api.deleteTransfer&&<button role="menuitem" className="delete-action" onClick={()=>{setDeleting({message:menu.message,file:menu.file,mode:state.cleanupPolicy?.deletionMode??'trash'});setMenu(null);}}><Trash2 size={16}/>Delete</button>}<div className="menu-note">{menu.message.status==='local'?'Stored only on this laptop':'Stored in your Google Drive'}</div></PointerMenu>}
    {settings&&<div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setSettings(false);}}><section className="settings-modal" role="dialog" aria-modal="true" aria-label="riilay settings"><button className="modal-close icon-button" aria-label="Close settings" onClick={()=>setSettings(false)}><X size={21}/></button><div className="settings-symbol"><Settings size={25}/></div><div className="settings-context-line"><span className="eyebrow">PERSONAL SPACE</span><ConnectionStatus bytes={state.storageBytes} connected={state.mode==='google'&&!state.error} status={cloudLabel}/></div><h2>Your riilay Connection</h2><p className="modal-description">riilay uses your Google account to keep transfers ready for your other devices.</p>
      <fieldset className="appearance-settings"><legend>Appearance</legend><div role="radiogroup" aria-label="Appearance">{(['system','light','dark'] as const).map(value=><button key={value} role="radio" aria-checked={theme===value} onClick={()=>setTheme(value)}>{value==='system'?'System':value==='light'?'Light':'Dark'}</button>)}</div></fieldset>
      {state.mode==='google'?<div className="connected-account"><div className="avatar">{initials(account)}</div><div><strong>{state.profile?.name}</strong><span>{state.profile?.email}</span></div><CheckCheck size={22}/></div>:<div className="setup-steps"><h3>One-time Google setup</h3><p>Create a Google Cloud project and enable <strong>Google Drive API</strong>. In Google Auth Platform, create an <strong>External</strong> consent screen, add your email as a test user, then create a <strong>Desktop app</strong> OAuth client. Download its JSON and import it below.</p><div className="setup-links"><button onClick={()=>run(()=>api.openLink('setup'))}>Open Google Cloud <ArrowUpRight size={14}/></button><button onClick={()=>run(()=>api.openLink('api'))}>Enable Drive API <ArrowUpRight size={14}/></button></div><div className="config-state"><FileText size={19}/><div><strong>{state.configured?'Google configuration imported':'Desktop OAuth JSON'}</strong><small>{state.configured?'Ready to sign in':'Choose the JSON downloaded from Google Cloud'}</small></div>{state.configured?<Check size={18}/>:null}</div><button className="secondary-button import-button" disabled={state.signingIn} onClick={()=>run(()=>api.importCredentials(),'Google configuration imported')}>{state.configured?'Replace configuration':'Import Google configuration'}</button></div>}
      <LinkPreviewSettings/><div className="settings-permissions"><ShieldCheck size={18}/><p>riilay requests your basic profile and access to files it creates in Drive. Sign-in opens in your regular browser.</p></div>
      {state.signingIn?<div className="signin-wait"><LoaderCircle size={19} className="spin"/><span>Finish sign-in in your browser.</span><button onClick={()=>run(()=>api.cancelLogin())}>Cancel</button></div>:state.mode==='google'?<div className="settings-actions"><button className="secondary-button" onClick={()=>run(()=>api.openLink('drive'))}><Cloud size={16}/>Open Drive folder</button><button className="text-button signout" onClick={()=>run(()=>api.disconnect())}><LogOut size={16}/>Sign out</button></div>:<button className="google-button modal-google" disabled={!state.configured} onClick={async()=>{const result=await run(()=>api.connect());if(result?.mode==='google')setSettings(false);}}><GoogleIcon/>Continue with Google</button>}
      <div className="settings-footer"><span>Use riilay on your iPhone Home Screen.</span><small>Built to use the same Drive folder.</small></div>
    </section></div>}
    {lightbox&&<div className="lightbox" onClick={()=>setLightbox(null)}><button className="icon-button" aria-label="Close image"><X size={26}/></button><img src={lightbox} alt="Full-size attachment"/></div>}
    {toast&&<div className="toast" role="status"><Info size={17}/><span>{toast}</span><button aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={15}/></button></div>}
    <input ref={fileInput} className="hidden-file-input" type="file" multiple onChange={event=>{void stage(Array.from(event.target.files||[]));event.target.value='';}}/>
  </div>;
}
