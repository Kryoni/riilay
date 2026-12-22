import {isImageAttachment,isHeicImage} from '../src/imageFormats';
import {InlineVideo} from '../src/InlineVideo';
import {PointerMenu} from './PointerMenu';
import {DeleteConfirmation} from '../src/DeleteConfirmation';
import { clearLinkPreviewCache } from '../src/LinkPreview';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Trash2, ArrowDown, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Check, ChevronDown, Cloud, CloudCheck, Copy, FileText, Image as ImageIcon, Info, Moon, Sun, LoaderCircle, LogOut, MoreHorizontal, Paperclip, Plus, RefreshCw, Search, Send, Settings, Share2, ShieldCheck, Smartphone, WifiOff, X } from 'lucide-react';
import type { Attachment, Message, Target } from '../src/types';
import { relay, type WebState } from './service';
import { AdaptivePoller } from '../desktop/polling.mjs';
import { Aurora, TransferText, dayLabel } from '../src/Design';
import { browserPlatform, defaultDeviceName } from './device';
import { useWebTheme } from './useWebTheme';
import { useChatScroll } from '../src/useChatScroll';
import { RelaySettings } from './RelaySettings';
import { Header } from './Header';
import { RecentFiles } from './RecentFiles';
import { Toolbar } from './Toolbar';
import { useMessageMotion } from './useMessageMotion';
import { SignInGate, GateDissolve } from './SignInGate';
const previewMedia=(id:string)=>relay.preview(id);
const initial: WebState = { mode: 'disconnected', configured: false, profile: null, device: { id: '', name: defaultDeviceName(browserPlatform()), platform: browserPlatform() }, messages: [], syncing: false, signingIn: false, lastSync: null, error: null, skipped: 0, authReady: false, online: navigator.onLine, pendingCount: 0, driveFolderId: null, storageBytes: null };
const size = (value: number) => value < 1024 ? `${value} B` : value < 1024**2 ? `${(value/1024).toFixed(1)} KB` : `${(value/1024**2).toFixed(1)} MB`;
const day = (value: string) => new Date(value).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
const time = (value: string) => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const scopeKey = (state: WebState) => state.mode + ':' + (state.profile?.id || '') + ':' + (state.messages.at(-1)?.id || '');
const grouped = (messages: Message[], index: number) => index > 0 && messages[index-1].sender.deviceId === messages[index].sender.deviceId && day(messages[index-1].createdAt) === day(messages[index].createdAt) && Math.abs(Date.parse(messages[index].createdAt) - Date.parse(messages[index-1].createdAt)) < 5 * 60_000;
function Photo({ file, revision, open }: { file: Attachment; revision: string; open: (url: string, name: string) => void }) {
  const [url, setUrl] = useState<string|null>(null);
  const [loading,setLoading]=useState(false);
  const host=useRef<HTMLElement|null>(null);
  useEffect(() => {
    let active = true; let owned: string|null = null;
    setUrl(null);
    const load=()=>{if(!active)return;setLoading(true);void relay.preview(file.id).then(value => { owned = value; if (active) setUrl(value); else if (value) URL.revokeObjectURL(value); }).catch(() => {}).finally(()=>{if(active)setLoading(false);});};
    let observer:IntersectionObserver|undefined;
    // A status update replaces an already-rendered preview. Load it directly;
    // its old button is about to be removed and cannot remain an observer target.
    if(isHeicImage(file)&&!url&&host.current){observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer?.disconnect();load();}},{rootMargin:'150px'});observer.observe(host.current);}else load();
    return () => { active = false;observer?.disconnect(); if (owned) URL.revokeObjectURL(owned); };
  }, [file.id, file.name, file.mimeType, revision]);
  return url ? <button ref={node=>{host.current=node;}} className="photo-preview" aria-label={`View ${file.name}`} onClick={() => open(url, file.name)}><img src={url} alt={file.name} loading="lazy" onError={() => setUrl(null)}/></button> : <div ref={node=>{host.current=node;}} className="photo-unavailable" aria-busy={loading}><ImageIcon size={26}/><span>{file.name}</span><small>{loading?'Preparing photo…':'Use the file menu to download or share'}</small></div>;
}
export default function WebApp() {
  const [state,setState]=useState(initial);
  useEffect(()=>{clearLinkPreviewCache();},[state.profile?.id,state.mode]);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [recentOpen,setRecentOpen]=useState(false);
  const [error,setError]=useState(()=>{const query=new URLSearchParams(location.search);return query.get('login')!=='failed'?'':query.get('reason')==='org_internal'?'riilay’s Google sign-in is restricted to its organization. The owner needs to change its Audience to External.':query.get('reason')==='access_denied'?'Access was denied. Please allow riilay and try again.':'Google sign-in did not finish. Please try again.';});
  const pending=useRef(false);
  const hadGate=useRef(false);
  const [dissolving,setDissolving]=useState(false);
  useLayoutEffect(()=>{
    if(!loaded)return;
    if(!state.authReady && state.mode!=='local'){hadGate.current=true;setDissolving(false);return;}
    if(hadGate.current){hadGate.current=false;setDissolving(true);const timer=setTimeout(()=>setDissolving(false),400);return()=>clearTimeout(timer);}
  },[loaded,state.authReady,state.mode]);
  useEffect(()=>{relay.state().then(value=>{setState(value);setLoaded(true);}).catch(()=>{setError('Could not check your sign-in. Reload to try again.');setLoaded(true);});return relay.onState(setState);},[]);
  const signIn=()=>{
    if(pending.current || !loaded)return;
    pending.current=true;setBusy(true);setError('');
    void relay.connect().catch(error=>setError(error instanceof Error?error.message:'Google sign-in failed. Please try again.')).finally(()=>{pending.current=false;setBusy(false);});
  };
  if(!loaded)return <><Aurora/><div className="session-check" role="status">Opening riilay…</div></>;
  if(!state.authReady && state.mode!=='local')return <><Aurora/><SignInGate checking={false} busy={busy} error={error} signIn={signIn}/></>;
  return <><div className="relay-reveal"><RelayChat initialState={state}/></div>{dissolving&&<GateDissolve/>}</>;
}
function RelayChat({initialState}:{initialState:WebState}) {
  const [state, setState] = useState(initialState);
  const [loaded, setLoaded] = useState(true);
  const [query, setQuery] = useState(''); const [searching, setSearching] = useState(false);
  const [text, setText] = useState(''); const target: Target = 'all';
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false); const [settings, setSettings] = useState(false);
  const [staging,setStaging]=useState(false);
  const textRef=useRef(text);textRef.current=text;
  const [deleting,setDeleting]=useState<{message:Message;file?:Attachment;mode:'trash'|'permanent'}|null>(null);
  const [recentOpen,setRecentOpen]=useState(false);
  const [toast, setToast] = useState('');
  const [install, setInstall] = useState(false);
  const [actions, setActions] = useState<{ message: Message; file?: Attachment; point?: {x:number;y:number} }|null>(null);
  const [shareFile, setShareFile] = useState<File|null>(null); const [preparing, setPreparing] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; name: string }|null>(null);
  const [draftScope, setDraftScope] = useState('');
  const feed = useRef<HTMLDivElement>(null); const composer = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const sendingRef=useRef(false);
  const { scrollToBottom, jumpToBottom, showJumpToBottom, hasNewMessages } = useChatScroll(feed, scopeKey(state));
  const { theme, dark, setTheme } = useWebTheme();
  const [wide, setWide] = useState(() => matchMedia('(min-width:900px)').matches);
  useEffect(() => { const media = matchMedia('(min-width:900px)'); const update = () => setWide(media.matches); media.addEventListener('change', update); return () => media.removeEventListener('change', update); }, []);
  useEffect(()=>{document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#141413':'#f7f5f0');},[dark]);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const footer = useRef<HTMLElement>(null);
  const topStack = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const top=topStack.current, bottom=footer.current;if(!top||!bottom)return;
    let frame=0;
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const parent=bottom.parentElement;if(!parent)return;for(const [name,height] of [['--composer-size',bottom.getBoundingClientRect().height],['--header-size',top.getBoundingClientRect().height]] as const){const value=`${height}px`;if(parent.style.getPropertyValue(name)!==value)parent.style.setProperty(name,value);}});};
    const observer=new ResizeObserver(update);observer.observe(top);observer.observe(bottom);update();return()=>{observer.disconnect();cancelAnimationFrame(frame);};
  }, []);
  const scope = state.mode + ':' + (state.profile?.id || '');
  const motion=useMessageMotion(state.messages,scope,loaded,query);
  const shareCache=useRef({scope,files:new Map<string,File>()});
  if(shareCache.current.scope!==scope)shareCache.current={scope,files:new Map()};
  const run = useCallback(async <T,>(action: () => Promise<T>, success?: string): Promise<T|undefined> => {
    try { const result = await action(); if (success) setToast(success); return result; }
    catch (error) { if ((error as Error).name !== 'AbortError') setToast((error as Error).message || 'Something went wrong.'); return undefined; }
  }, []);
  useEffect(() => { relay.state().then(value => { setState(value); setLoaded(true); }).catch(error => setToast(error.message)); return relay.onState(setState); }, []);
  useEffect(() => {
    const poller = new AdaptivePoller(() => relay.sync(), { visible: () => document.visibilityState === 'visible', focused: () => document.hasFocus(), pauseHidden: true });
    const refresh = () => poller.visibilityChanged(); const online = () => { if (document.visibilityState === 'visible') void relay.sync(); };
    let last = 0;
    const activity = () => { if (Date.now()-last >= 1000) { last=Date.now(); poller.activity(); } };
    poller.start();
    for (const event of ['pointerdown','pointermove','keydown','wheel','scroll']) document.addEventListener(event,activity,{passive:true,capture:true});
    document.addEventListener('visibilitychange', refresh); window.addEventListener('online', online); window.addEventListener('offline', online); window.addEventListener('pageshow', refresh);
    window.addEventListener('focus',refresh); window.addEventListener('blur',refresh);
    return () => { poller.stop(); for (const event of ['pointerdown','pointermove','keydown','wheel','scroll']) document.removeEventListener(event,activity,true); window.removeEventListener('focus',refresh); window.removeEventListener('blur',refresh); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('online', online); window.removeEventListener('offline', online); window.removeEventListener('pageshow', refresh); };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    let active = true; setActions(null); setLightbox(null); setDraftScope('');
    relay.draft().then(draft => { if (active) { setText(draft.text); setAttachments(draft.attachments); setDraftScope(scope); } }).catch(error => setToast(error.message));
    return () => { active = false; };
  }, [scope, loaded]);
  useEffect(() => {
    if (!loaded || draftScope !== scope || busy) return;
    const timer = setTimeout(() => { void run(() => relay.saveDraft({ text, target, stagedIds: attachments.map(file => file.id) })); }, 400);
    return () => clearTimeout(timer);
  }, [text, target, attachments, scope, loaded, draftScope, busy, run]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 1600); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setRecentOpen(false); setSettings(false); setActions(null); setLightbox(null); setInstall(false); setSearching(false); setQuery(''); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!settings && (!actions || actions.point) && !install && !lightbox && !deleting && !recentOpen) return;
    const dialog = document.querySelector<HTMLElement>('.dialog-backdrop [role="dialog"], .dialog-backdrop [role="alertdialog"], .photo-lightbox');
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement|null;
    const background = Array.from(document.querySelectorAll<HTMLElement>('.app-header,.workspace-nav,.recent-files,.connection-banner,.conversation,.composer-area,.jump-to-bottom')).filter(element=>!dialog.contains(element));
    background.forEach(element => { element.inert = true; });
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),summary')).filter(element => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable(); if (!items.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
    };
    dialog.addEventListener('keydown', trap);
    return () => { background.forEach(element => { element.inert = false; }); dialog.removeEventListener('keydown', trap); if (previous?.isConnected) previous.focus(); };
  }, [settings, actions, install, lightbox,deleting,recentOpen]);
  useEffect(() => { if (composer.current) { composer.current.style.height = 'auto'; composer.current.style.height = `${Math.min(composer.current.scrollHeight, 112)}px`; } }, [text]);
  useEffect(() => {
    let active = true; setShareFile(null); setPreparing(false);
    if (actions?.file && typeof navigator.share === 'function') {
      const file = actions.file; setPreparing(true);
      relay.fileBlob(file.id).then(blob => { if (active) setShareFile(new File([blob], file.name, { type: file.mimeType })); }).catch(() => {}).finally(() => { if (active) setPreparing(false); });
    }
    return () => { active = false; };
  }, [actions]);
  const messages = useMemo(() => state.messages.filter(message => !query || (message.text + ' ' + message.attachments.map(file => file.name).join(' ')).toLowerCase().includes(query.toLowerCase())), [state.messages, query]);
  const disabled = !loaded || draftScope !== scope || state.mode === 'disconnected' || (busy && !state.syncing) || state.signingIn;
  const status = state.mode === 'local' ? 'Demo · stored on this device' : !state.online ? 'Offline · transfers wait here' : state.mode === 'google' ? !state.authReady ? 'Reconnect to refresh Drive' : state.syncing ? 'Refreshing Drive…' : state.error ? 'Sync needs attention' : 'Connected to Google Drive' : 'Your personal transfer space';
  async function connect() {
    if (!state.configured) { setSettings(true); return; }
    await run(() => relay.connect());
  }
  async function stage(files: File[]) {
    if (disabled) return;
    if (attachments.length + files.length > 20) { setToast('Attach up to 20 files at a time.'); return; }
    setStaging(true);setBusy(true); const added: Attachment[] = [];
    try {
      for (const file of files) added.push(await relay.stageFile(file));
      const next = [...attachments, ...added];
      await relay.saveDraft({ text:textRef.current, target, stagedIds: next.map(file => file.id) }); setAttachments(next);
    } catch (error) { for (const file of added) await relay.unstage(file.id).catch(() => {}); setToast((error as Error).message); }
    finally { setBusy(false);setStaging(false);requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement===picker.current)composer.current?.focus({preventScroll:true});}); }
  }
  async function send() {
    if (disabled || sendingRef.current || (!text.trim() && !attachments.length)) return;
    sendingRef.current=true;
    scrollToBottom();
    const submittedText=text;const submittedIds=attachments.map(file=>file.id);
    const result = await run(() => relay.send({ text:submittedText, target, stagedIds:submittedIds }));
    if (result?.accepted) { setText(current=>current===submittedText?'':current); setAttachments(current=>current.filter(file=>!submittedIds.includes(file.id))); scrollToBottom(); }
    sendingRef.current=false;
  }
  function menu(message: Message, file?: Attachment, point?: {x:number;y:number}) { setActions({ message, file, point }); }
  const closeActions=useCallback(()=>setActions(null),[]);
  async function download(id: string) { const name = await run(() => relay.download(id)); if (name) { setToast(`Download started: ${name}`); setActions(null); } }
  async function share(text?: string, attachment?: Attachment) {
    if(!navigator.share){setToast('Sharing is not available in this browser. Use Copy or Download.');return;}
    const cache=shareCache.current;
    try {
      if(attachment){
        let file=cache.files.get(attachment.id);
        if(!file){const blob=await relay.fileBlob(attachment.id);if(cache!==shareCache.current)throw new Error('The account changed. Choose the file again.');file=new File([blob],attachment.name,{type:attachment.mimeType});cache.files.set(attachment.id,file);}
        if(!navigator.canShare?.({files:[file]})){setToast('This browser cannot share this file. Use Download.');return;}
        if(navigator.userActivation&&!navigator.userActivation.isActive){setToast('File ready. Tap Share again to open the share sheet.');return;}
        await navigator.share({files:[file]});
      }else await navigator.share({text:text||''});
    }catch(error){if((error as Error).name!=='AbortError')setToast((error as Error).message||'Could not share this transfer.');}
  }
  const actionContent=actions?<><div className="panel-header"><div><h2>{actions.file?.name || 'Message'}</h2><small>{actions.file ? size(actions.file.size) : 'Choose an action'}</small></div>{!actions.point&&<button className="icon-button" aria-label="Close actions" onClick={closeActions}><X size={22}/></button>}</div>
      {actions.message.text && <button onClick={() => void run(() => relay.copyText(actions.message.text), 'Copied text')}><Copy size={19}/>Copy text</button>}
      {actions.file && <>{isImageAttachment(actions.file) && <button onClick={() => void run(() => relay.copyImage(actions.file!.id), 'Copied image')}><ImageIcon size={19}/>Copy image</button>}<button onClick={() => void download(actions.file!.id)}><ArrowDownToLine size={19}/>Download file</button>{!!navigator.share && <button disabled={!shareFile || !navigator.canShare?.({ files: [shareFile] })} onClick={() => { if (shareFile) void run(() => navigator.share({ files: [shareFile] })); }}><Share2 size={19}/>{preparing ? 'Preparing file…' : 'Save / share'}</button>}{!actions.file.id.startsWith('local_') && <a href={`https://drive.google.com/file/d/${encodeURIComponent(actions.file.id)}/view`} target="_blank" rel="noopener noreferrer"><Cloud size={19}/>Open in Google Drive <ArrowUpRight size={15}/></a>}</>}
      {!actions.file && !!navigator.share && actions.message.text && <button onClick={() => void run(() => navigator.share({ text: actions.message.text }))}><Share2 size={19}/>Share text</button>}
      {actions.message.status === 'failed' && <button disabled={(busy && !state.syncing) || state.signingIn || !state.authReady} onClick={() => { void run(() => relay.retry(actions.message.id)); setActions(null); }}><RefreshCw size={19}/>Retry upload</button>}
      {actions.message.status==='sent'&&state.mode==='google'&&<button className="delete-action" onClick={()=>{setDeleting({message:actions.message,file:actions.file,mode:state.cleanupPolicy?.deletionMode??'trash'});setActions(null);}}><Trash2 size={19}/>Delete</button>}
      <p>{actions.message.status === 'sent' ? 'Stored in your Google Drive' : actions.message.status === 'local' ? 'Demo file · stored on this device' : 'Upload pending · stored on this device'}</p>
</>:null;
  const header = <Header wide={wide} state={state} status={status} busy={busy} dark={dark} searching={searching} query={query} search={setSearching} changeQuery={setQuery} settings={() => setSettings(true)} openFile={menu} recent={()=>setRecentOpen(true)}/>;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
  return <div className="web-shell" data-relay-design="aurora" onDragEnter={event => { if (!disabled && event.dataTransfer.types.includes('Files')) { event.preventDefault(); dragDepth.current++; setDragging(true); } }} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDragLeave={event => { if (event.dataTransfer.types.includes('Files') && --dragDepth.current <= 0) { dragDepth.current=0; setDragging(false); } }} onDrop={event => { if(event.dataTransfer.files.length){event.preventDefault();dragDepth.current=0;setDragging(false);void stage(Array.from(event.dataTransfer.files));} }}>
    <Aurora/>
    {wide && header}
    <div className="web-chat">
    <div className="top-stack" ref={topStack}>{!wide && header}
    {state.mode === 'google' && !state.authReady && <div className="connection-banner"><Cloud size={17}/><span>Saved history is ready. Connect to get new transfers.</span><button onClick={connect} disabled={state.signingIn}>Reconnect</button></div>}
    {!state.online && <div className="connection-banner offline-banner"><WifiOff size={17}/><span>Offline. New sends stay on this device until connected.</span></div>}
    {state.mode === 'local' && <div className="connection-banner demo-banner"><Info size={17}/><span>Local demo. Nothing uploads to Google Drive.</span><button onClick={connect}>Connect</button></div>}
    {state.error && <div className="connection-banner error-banner" role="alert"><Info size={17}/><span>{state.error}</span><button onClick={() => void run(() => relay.sync())}>Retry</button></div>}
    </div>
    {showJumpToBottom && <button className="icon-button jump-to-bottom" aria-label="Jump to latest messages" title="Jump to latest messages" onClick={jumpToBottom}><ArrowDown size={21}/>{hasNewMessages && <span className="new-badge">New</span>}</button>}
    <main className="conversation" ref={feed} aria-label="Transfer conversation">
      {state.mode === 'disconnected' ? <section className="welcome"><span className="eyebrow">YOUR PRIVATE TRANSFER SPACE</span><h2>Text, photos, and files.<br/>Right where you need them.</h2><p>Send from your laptop. Pick up on your phone.<br/>Everything waits in your own Google Drive.</p><button className="primary-button google-connect" disabled={!loaded || state.signingIn} onClick={connect}>{state.signingIn ? <LoaderCircle size={19} className="spin"/> : <span className="google-g" aria-hidden="true">G</span>}{state.signingIn ? 'Waiting for Google…' : 'Continue with Google'}</button><button className="text-button" disabled={!loaded} onClick={() => void run(() => relay.localMode())}>Try it on this device <ArrowUpRight size={15}/></button><div className="welcome-privacy"><ShieldCheck size={15}/><span>Private files. Your account. No subscription.</span></div>{!isStandalone && <button className="install-link" onClick={() => setInstall(true)}><Plus size={16}/>Add riilay to your Home Screen</button>}</section> : !state.messages.length ? <section className="empty-chat"><div className="empty-icon"><ArrowLeftRight className="phone-only" size={30}/><ArrowLeftRight className="desktop-only" size={38}/></div><span className="eyebrow">YOUR TRANSFER SPACE</span><h2><span className="phone-only">Your next thing goes here.</span><span className="desktop-only">Welcome to your conversation.</span></h2><p>A quick note, a photo, or the file you need on your laptop.</p><div className="empty-actions"><button onClick={() => composer.current?.focus()}><Copy size={18}/>Write a note</button><button className="phone-only" disabled={disabled} onClick={() => picker.current?.click()}><ImageIcon size={18}/>Add a file or photo</button><button className="desktop-only" disabled={disabled} onClick={() => picker.current?.click()}><Paperclip size={18}/>Drop in your first file</button></div></section> : null}
      {messages.map((message, index) => <div key={message.id}>{(index === 0 || day(message.createdAt) !== day(messages[index-1].createdAt)) && <div className="day-divider"><span>{dayLabel(message.createdAt)}</span></div>}<article className={`transfer-message ${motion.fresh.has(message.id)?'new-drop':''} ${motion.failed.has(message.id)?'new-failure':''} ${message.sender.deviceId === state.device.id ? 'own-message' : ''} ${grouped(messages, index) ? 'grouped-message' : ''}`} onContextMenu={event => { event.preventDefault(); menu(message,undefined,{x:event.clientX,y:event.clientY}); }}>
        <div className="message-content">{message.text&&<Toolbar text={message.text} download={download} share={share} notify={setToast}/>}<div className="message-meta">{message.sender.deviceId === state.device.id && <strong>You</strong>}<time dateTime={message.createdAt}>{time(message.createdAt)}</time>{message.status === 'sent' && <span className="delivery-sent message-saved" role="img" aria-label="Saved to Drive" title="Saved to Drive"><CloudCheck size={13}/></span>}</div>
          {message.text && <TransferText text={message.text}/>}
          {!!message.attachments.length && <div className="attachment-list">{message.attachments.map(file => <div className={`attachment ${isImageAttachment(file) ? 'photo-attachment' : file.mimeType.startsWith('video/')?'video-attachment':'document-attachment'}`} key={file.id} role="group" aria-label={`Attachment ${file.name}`} onContextMenu={event=>{event.preventDefault();event.stopPropagation();menu(message,file,{x:event.clientX,y:event.clientY});}}><Toolbar file={file} download={download} share={share} notify={setToast}/>{isImageAttachment(file) && <Photo file={file} revision={`${state.authReady}:${message.status}`} open={(url,name) => setLightbox({ url,name })}/>}{file.mimeType.startsWith('video/')&&<InlineVideo file={file} load={previewMedia} download={download}/>}
          {!isImageAttachment(file)&&!file.mimeType.startsWith('video/') && <div className="file-row"><div className="file-icon"><FileText size={22}/></div><div className="file-copy"><strong>{file.name}</strong><small>{size(file.size)}</small></div></div>}{message.status==='uploading'&&<div className="transfer-progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={message.progress||0}><i style={{transform:`scaleX(${(message.progress||0)/100})`}}/></div>}</div>)}</div>}
          {message.status!=='sent'&&<div className={`delivery-status delivery-${message.status} ${message.status === 'failed' ? 'failed' : ''}`}>{message.status === 'local' ? <><Check size={13}/><span>Saved on this device · Demo</span></> : message.status === 'uploading' ? <><LoaderCircle size={13} className="spin"/><span>Uploading {message.progress || 0}%</span></> : message.status === 'queued' ? <><Cloud size={13}/><span>Queued on this device · Not in Drive yet</span></> : <><Info size={13}/><span>{message.error}</span><button disabled={(busy && !state.syncing) || state.signingIn || !state.authReady} onClick={() => void run(() => relay.retry(message.id))}>Retry</button></>}</div>}
        </div></article></div>)}
      {state.messages.length > 0 && !messages.length && <div className="no-results"><Search size={26}/><h2>{query ? 'No transfers found' : 'No transfers yet'}</h2><p>{query ? 'Try another word or filename.' : 'Your matching transfers will appear here.'}</p></div>}
    </main>
    <footer className="composer-area" ref={footer}>
      <div className="composer">
        {!!attachments.length && <div className="draft-attachments">{attachments.map(file => <div key={file.id}><Paperclip size={16}/><span>{file.name}<small>{size(file.size)}</small></span><button className="icon-button" disabled={busy && !state.syncing} aria-label={`Remove ${file.name}`} onClick={() => void run(async () => { const next = attachments.filter(item => item.id !== file.id); await relay.saveDraft({ text, target, stagedIds: next.map(file => file.id) }); await relay.unstage(file.id); setAttachments(next); })}><X size={16}/></button></div>)}</div>}
        <div className="composer-row"><button className="attach-button" aria-label="Attach photos or files" disabled={disabled} onClick={() => picker.current?.click()}>{busy ? <LoaderCircle size={22} className="spin"/> : <Plus size={23}/>}</button><textarea ref={composer} inputMode="text" enterKeyHint="send" autoCapitalize="sentences" autoCorrect="on" spellCheck={true} rows={1} maxLength={32000} aria-label="Message" placeholder={state.mode === 'disconnected' ? 'Connect Google to start' : 'Paste text, a link, or drop a file'} disabled={disabled && !staging} value={text} onChange={event => setText(event.target.value)} onPaste={event => { if (event.clipboardData.files.length) { event.preventDefault(); void stage(Array.from(event.clipboardData.files)); } }} onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || !event.shiftKey) && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}/><button className="send-button" aria-label="Send message" disabled={disabled || (!text.trim() && !attachments.length)} onClick={send}><Send size={19}/></button></div>
      </div>{state.pendingCount > 0 && state.mode !== 'local' && <div className="pending-note">{state.pendingCount} upload{state.pendingCount === 1 ? '' : 's'} pending</div>}
    </footer>
    </div>
    {dragging && <div className="drop-overlay"><Paperclip size={28}/><strong>Drop to attach</strong></div>}
    {recentOpen && <div className="dialog-backdrop" onClick={event=>{if(event.target===event.currentTarget)setRecentOpen(false);}}><section className="settings-panel" role="dialog" aria-modal="true" aria-label="Recent files"><button className="icon-button" aria-label="Close recent files" onClick={()=>setRecentOpen(false)}><X size={22}/></button><RecentFiles state={state} open={(message,file)=>{setRecentOpen(false);menu(message,file);}}/></section></div>}
    {settings && <RelaySettings unsentCount={state.pendingCount+((text.trim()||attachments.length)?1:0)} state={state} theme={theme} setTheme={setTheme} close={()=>setSettings(false)} notify={setToast} busy={busy} openFile={menu}/>}
    {actions && (actions.point?<PointerMenu point={actions.point} close={closeActions}>{actionContent}</PointerMenu>:<div className="dialog-backdrop action-backdrop" onClick={event=>{if(event.target===event.currentTarget)closeActions();}}><section className="action-sheet" role="dialog" aria-modal="true" aria-label="Transfer actions">{actionContent}</section></div>)}
    {deleting&&<DeleteConfirmation name={deleting.file?.name||deleting.message.text||'Message'} file={!!deleting.file} mode={deleting.mode} close={()=>setDeleting(null)} confirm={async()=>{await relay.deleteTransfer(deleting.message.id,deleting.file?.id,deleting.mode);shareCache.current.files.clear();setLightbox(null);setToast(deleting.mode==='permanent'?'Permanently deleted':'Moved to Drive Trash');}}/>}
    {install && <div className="dialog-backdrop" onClick={event => { if (event.target === event.currentTarget) setInstall(false); }}><section className="settings-panel install-panel" role="dialog" aria-modal="true" aria-label="Add riilay to Home Screen"><div className="panel-header"><h2>riilay on your Home Screen</h2><button className="icon-button" aria-label="Close install guide" onClick={() => setInstall(false)}><X size={22}/></button></div><div className="install-icon"><ArrowLeftRight size={33}/></div><ol><li>Open the hosted riilay link in <strong>Safari</strong> on your iPhone.</li><li>Tap Safari’s <strong>Share</strong> button <Share2 size={16}/>.</li><li>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li></ol><p>Open riilay from its icon whenever you need your transfers. New files appear after you connect and refresh.</p><button className="primary-button" onClick={() => setInstall(false)}>Got it</button></section></div>}
    {lightbox && <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label={lightbox.name} onClick={() => setLightbox(null)}><button className="icon-button" aria-label="Close photo" onClick={() => setLightbox(null)}><X size={25}/></button><img src={lightbox.url} alt={lightbox.name}/></div>}
    {toast && <div className="toast" role="status"><Info size={18}/><span>{toast}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast('')}><X size={17}/></button></div>}
    <input ref={picker} type="file" className="hidden-input" multiple onChange={event => { void stage(Array.from(event.target.files || [])); event.target.value = ''; }}/>
  </div>;
}

