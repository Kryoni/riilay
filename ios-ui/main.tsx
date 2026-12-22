import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowDownToLine,Camera,Check,CloudCheck,Copy,FileText,Files,Film,Folder,Image as ImageIcon,LoaderCircle,MoreHorizontal,Play,Plus,Search,Send,Settings,Share2,X} from 'lucide-react';
import {BrandMark,BrandWordmark} from '../src/Brand';
import {Aurora,TransferText,dayLabel} from '../src/Design';
import {setPreviewsEnabled} from '../src/LinkPreview';
import type {Attachment,Message} from '../src/types';
import {FeedPosition} from './scroll';
import {ItemMenu,useItemHold,type MenuTarget,type OpenMenu} from './ItemMenu';
import '../web/design.css';
import './native.css';

type NativeRecord = Message & {progress?:number;error?:string};
interface State {messages:NativeRecord[];deviceID:string;draft:string;draftSequence:number;staged:Attachment[];dark:boolean;previews:boolean;foreground:boolean;hasOlder:boolean;loadingHistory:boolean;syncing:boolean;restoring:boolean;online:boolean;busy:boolean;error?:string;notice?:string;revision:number;inlineVideoID?:string;inlineVideoLoading?:boolean;nativeInputs?:boolean;nativeMenus?:boolean;nativeBars?:boolean;reduceTransparency?:boolean;composerHeight?:number;viewport?:{top:number;bottom:number;left:number;right:number}}
declare global {interface Window {webkit?:{messageHandlers:{riilay:{postMessage:(value:unknown)=>Promise<unknown>}}};riilayReceive?:(state:State)=>void;riilaySearch?:(query:string)=>void;riilayScrollToLatest?:()=>void;riilayToggleSearch?:()=>void}}
export async function native<T=unknown>(action:string,args:Record<string,unknown>={}):Promise<T>{
  if(!window.webkit)throw Error('Native service unavailable');
  return await window.webkit.messageHandlers.riilay.postMessage({action,...args}) as T;
}
// Reuse the website's link renderer, with its requests handled by the native
// preview service. OAuth credentials and filesystem paths never enter JS.
window.relay={linkPreview:(url:string)=>native('linkPreview',{url})} as typeof window.relay;
const empty:State={messages:[],deviceID:'',draft:'',draftSequence:0,staged:[],dark:false,previews:true,foreground:false,hasOlder:false,loadingHistory:false,syncing:false,restoring:false,online:true,busy:false,revision:0,nativeInputs:!!window.webkit,nativeMenus:!!window.webkit};
const bytes=(n:number)=>n<1000?`${n} B`:`${(n/1000**Math.min(4,Math.floor(Math.log10(n)/3))).toFixed(1)} ${['B','kB','MB','GB','TB'][Math.min(4,Math.floor(Math.log10(n)/3))]}`;
function App(){
  const [state,setState]=useState(empty),[searching,setSearching]=useState(false),[query,setQuery]=useState(''),[draft,setDraft]=useState(''),[menu,setMenu]=useState(false),[away,setAway]=useState(false),[toast,setToast]=useState(''),[itemMenu,setItemMenu]=useState<MenuTarget|null>(null);
  const [arrowDismissed,setArrowDismissed]=useState(false);
  const feed=useRef<HTMLElement>(null),rows=useRef<HTMLDivElement>(null),top=useRef<HTMLDivElement>(null),footer=useRef<HTMLElement>(null),input=useRef<HTMLInputElement>(null),textarea=useRef<HTMLTextAreaElement>(null),position=useRef<FeedPosition|null>(null),prepend=useRef<{id:string}|null>(null),pendingOlder=useRef(false),lastDraft=useRef(''),draftVersion=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const inputState=useRef({native:false,nativeMenus:false,searching:false,query:'',suspended:false});
  inputState.current={native:!!state.nativeInputs,nativeMenus:!!state.nativeMenus,searching,query,suspended:menu||!!itemMenu};
  const reportInputs=(focus?:'search')=>{
    if(!inputState.current.native)return;
    const rect=(node:HTMLElement|null)=>{if(!node)return null;const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
    const visible=feed.current?.getBoundingClientRect(),headerEdge=top.current?.getBoundingClientRect().bottom,composerEdge=footer.current?.getBoundingClientRect().top;
    const itemRect=(node:HTMLElement)=>{const r=node.getBoundingClientRect(),x=Math.max(r.left,visible?.left??0),y=Math.max(r.top,visible?.top??0,(headerEdge??0)+10),right=Math.min(r.right,visible?.right??innerWidth),bottom=Math.min(r.bottom,visible?.bottom??innerHeight,(composerEdge??innerHeight)-12);return{x,y,width:right-x,height:bottom-y};};
    const items=inputState.current.nativeMenus?Array.from(document.querySelectorAll<HTMLElement>('[data-record-id]')).sort((a,b)=>Number(!!b.dataset.fileId)-Number(!!a.dataset.fileId)).map(node=>{
      const card=node.closest<HTMLElement>('.message-content')!;
      const grouped=card.querySelectorAll('.attachment-list>.attachment').length>1;
      const preview=node.dataset.fileId&&grouped?(node.querySelector<HTMLElement>('.photo-preview')||node):card;
      return{recordID:node.dataset.recordId,...(node.dataset.fileId?{fileID:node.dataset.fileId}:{}),rect:itemRect(node),previewRect:itemRect(preview),cornerRadius:parseFloat(getComputedStyle(preview).borderTopLeftRadius)||18};
    }).filter(item=>item.rect.width>0&&item.rect.height>0&&item.previewRect.width>0&&item.previewRect.height>0):[];
    const videos=Array.from(document.querySelectorAll<HTMLElement>('.video-preview')).map(node=>({id:node.dataset.videoId,rect:rect(node)}));
    const videoOcclusions=Array.from(document.querySelectorAll<HTMLElement>('.toast,.ios-item-menu,.ios-attachment-menu,.ios-history-loading')).map(node=>rect(node));
    const jump=document.querySelector<HTMLButtonElement>('.jump-to-bottom'),footerBounds=footer.current?.getBoundingClientRect();
    const jumpRect=jump&&footerBounds?{x:footerBounds.x+jump.offsetLeft,y:footerBounds.y+jump.offsetTop,width:jump.offsetWidth,height:jump.offsetHeight}:null;
    void native('inputLayout',{items,videos,videoOcclusions,jump:jumpRect,jumpVisible:!!jump&&!jump.disabled,header:rect(document.querySelector('header')),brandMark:rect(document.querySelector('.relay-logo-tile')),wordmark:rect(document.querySelector('.compact-name h1')),searchButton:rect(document.querySelector('.header-search')),settingsButton:rect(document.querySelector('.header-settings')),recentButton:rect(document.querySelector('.header-recent')),searchClose:rect(document.querySelector('.search-clear-close')),searching:inputState.current.searching,composerSurface:rect(document.querySelector('.composer-row')),composer:rect(document.querySelector('.composer-row')),attach:rect(document.querySelector('.attach-button')),send:rect(document.querySelector('.send-button')),message:inputState.current.suspended?null:rect(textarea.current),search:!inputState.current.suspended&&inputState.current.searching?rect(input.current):null,query:inputState.current.query,...(focus?{focus}:{})}).catch(()=>{});
  };
  const openMenu:OpenMenu=target=>{if(inputState.current.nativeMenus){const r=target.node.getBoundingClientRect();void native('itemActions',{recordID:target.record.id,...(target.file?{fileID:target.file.id}:{}),rect:{x:r.x,y:r.y,width:r.width,height:r.height}}).catch(e=>notify(e.message));return;}setMenu(false);setItemMenu(target);void native('blurInputs').catch(()=>{});};
  const notify=(message:string)=>{setToast(message);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(''),1800);};
  const act=async(action:string,args:Record<string,unknown>={})=>{try{if(['settings','recent','camera','photos','files','fileMenu','messageMenu'].includes(action))(document.activeElement as HTMLElement)?.blur();return await native(action,args);}catch(e){notify(String((e as Error).message));}};
  useEffect(()=>{
    window.riilayReceive=value=>{
      if(prepend.current&&value.messages.findIndex(record=>record.id===prepend.current!.id)>0){position.current?.preparePrepend();prepend.current=null;}
      else position.current?.beforeUpdate();
      // Commit and restore within the same bridge callback, before a frame or
      // a queued WebKit scroll event can adopt the shifted rows as its anchor.
      flushSync(()=>setState(value));position.current?.layout();if(value.draftSequence>=draftVersion.current&&lastDraft.current!==value.draft){lastDraft.current=value.draft;setDraft(value.draft);}
    };
    window.riilaySearch=value=>setQuery(value);
    window.riilayScrollToLatest=()=>{setArrowDismissed(true);prepend.current=null;position.current?.jump(true);};
    void native('ready');
    return()=>{delete window.riilayReceive;delete window.riilaySearch;delete window.riilayScrollToLatest;clearTimeout(timer.current);};
  },[]);
  useLayoutEffect(()=>{document.documentElement.dataset.theme=state.dark?'dark':'light';document.documentElement.style.colorScheme=state.dark?'dark':'light';document.documentElement.dataset.reduceTransparency=state.reduceTransparency?'true':'false';setPreviewsEnabled(state.previews);},[state.dark,state.previews,state.reduceTransparency]);
  useLayoutEffect(()=>{if(state.viewport)for(const edge of ['top','bottom','left','right'] as const)document.documentElement.style.setProperty(`--native-safe-${edge}`,`${Math.max(0,state.viewport[edge])}px`);},[state.viewport?.top,state.viewport?.bottom,state.viewport?.left,state.viewport?.right]);
  useLayoutEffect(()=>{if(searching){if(state.nativeInputs)reportInputs('search');else input.current?.focus();}},[searching,state.nativeInputs]);
  useLayoutEffect(()=>{reportInputs();},[state.nativeInputs,searching,query,draft,menu,itemMenu,state.composerHeight,state.nativeMenus,state.nativeBars,state.revision,state.inlineVideoID,state.inlineVideoLoading,state.loadingHistory,away,arrowDismissed,toast,state.notice]);
  useLayoutEffect(()=>{window.riilayToggleSearch=()=>{if(searching){setSearching(false);setQuery('');void native('blurInputs');}else setSearching(true);};return()=>{delete window.riilayToggleSearch;};},[searching]);
  useLayoutEffect(()=>{
    const node=feed.current!,content=rows.current!;position.current=new FeedPosition(node,value=>{setAway(value);if(value&&!position.current?.animating)setArrowDismissed(false);});
    let previousY=0,touchY:number|undefined,requestedByPull=false;
    const read=(event:Event)=>{previousY=node.scrollTop;touchY=(event as TouchEvent).touches?.[0]?.clientY;requestedByPull=false;position.current?.read();void native('active');};
    const move=(event:TouchEvent)=>{
      position.current?.read();
      const y=event.touches?.[0]?.clientY;
      // A filtered/short feed may have no scroll range. Pulling toward older
      // messages must still work, without restoring a Load older button.
      if(!requestedByPull&&touchY!==undefined&&y!==undefined&&y-touchY>12&&node.scrollTop<=2){requestedByPull=true;void older();}
    };
    const wheel=(event:WheelEvent)=>{read(event);if(event.deltaY<0&&node.scrollTop<=2)void older();};
    const scroll=()=>{
      position.current?.scrolled();
      if(node.scrollTop<previousY&&node.scrollTop<120&&position.current?.userScrolling&&!position.current?.following)void older();
      previousY=node.scrollTop;
      cancelAnimationFrame(inputFrame);inputFrame=requestAnimationFrame(()=>reportInputs());
    };
    const layout=()=>{
      const chat=node.parentElement!;
      for(const [key,value] of [['--header-size',`${top.current!.getBoundingClientRect().height}px`],['--composer-size',`${footer.current!.getBoundingClientRect().height}px`]])if(chat.style.getPropertyValue(key)!==value)chat.style.setProperty(key,value);
      position.current?.layout();reportInputs();
    };
    let frame=0,inputFrame=0;
    const observer=new ResizeObserver(()=>{position.current?.layout();cancelAnimationFrame(frame);frame=requestAnimationFrame(layout);});for(const element of [node,content,top.current!,footer.current!])observer.observe(element);
    node.addEventListener('touchstart',read,{passive:true});node.addEventListener('touchmove',move,{passive:true});node.addEventListener('wheel',wheel,{passive:true});node.addEventListener('scroll',scroll,{passive:true});
    document.fonts.ready.then(()=>position.current?.layout());
    layout();return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(inputFrame);observer.disconnect();position.current?.cancel();node.removeEventListener('touchstart',read);node.removeEventListener('touchmove',move);node.removeEventListener('wheel',wheel);node.removeEventListener('scroll',scroll);};
  },[]);
  // The mounted scroll listener reads current pagination state through a ref.
  const latest=useRef(state);latest.current=state;
  async function older(){
    if(pendingOlder.current||!latest.current.hasOlder||latest.current.loadingHistory)return;
    pendingOlder.current=true;position.current?.read();
    const first=latest.current.messages[0];
    prepend.current=first?{id:first.id}:null;
    try{await act('older');}finally{pendingOlder.current=false;}
  }
  useLayoutEffect(()=>{
    position.current?.layout();
  },[state.revision,query]);
  const jumpToLatest=(animated=true)=>{setArrowDismissed(true);prepend.current=null;position.current?.jump(animated);};
  useLayoutEffect(()=>{if(state.foreground)jumpToLatest(false);},[state.foreground]);
  useLayoutEffect(()=>{const field=textarea.current!;field.style.height='auto';field.style.height=`${state.nativeInputs?(state.composerHeight||36):Math.min(120,Math.max(36,field.scrollHeight))}px`;reportInputs();},[draft,state.nativeInputs,state.composerHeight]);
  const changeDraft=(value:string)=>{setDraft(value);lastDraft.current=value;const version=++draftVersion.current;void native<string>('draft',{text:value,sequence:version}).then(saved=>{if(version===draftVersion.current&&saved!==value){lastDraft.current=saved;setDraft(saved);}}).catch(e=>notify(e.message));};
  const send=async()=>{try{if(!state.nativeInputs)await native('draft',{text:draft,sequence:draftVersion.current});jumpToLatest();await act('send');}catch(e){notify((e as Error).message);}};
  const records=state.messages.filter(r=>!query||(r.text+' '+r.attachments.map(f=>f.name).join(' ')).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const close=()=>{setSearching(false);setQuery('');if(state.nativeInputs)void native('blurInputs');};
  return <div className={`web-shell ios-main ${state.nativeInputs?'uses-native-inputs':''} ${state.nativeMenus?'uses-native-menus':''} ${state.nativeBars?'uses-native-bars':''} ${menu||itemMenu?'native-inputs-suspended':''}`} data-relay-design="aurora"><Aurora/><div className="web-chat">
    <div className="top-stack" ref={top}><header className="app-header compact-header unified-header" aria-hidden={state.nativeBars||undefined}>
      <div className="compact-brand"><div className="relay-logo-tile"><BrandMark size={32}/></div><div className="compact-name"><h1><BrandWordmark/></h1></div></div>
      <div className="header-controls"><nav className="workspace-actions" aria-label="riilay controls">
        <button className="icon-button header-search" aria-label={searching?'Close search':'Search transfers'} aria-expanded={searching} onClick={()=>searching?close():setSearching(true)}><Search size={19}/><span>Search</span></button>
        <button className="icon-button header-recent" aria-label="Recent files" onClick={()=>void act('recent')}><Files size={19}/></button>
        <button className="icon-button header-settings" aria-label="Settings" onClick={()=>void act('settings')}><Settings size={19}/><span>Settings</span></button>
      </nav></div>
      {searching&&<div className="workspace-search compact-search-row"><div className="search-input-wrap"><input ref={input} readOnly={!!state.nativeInputs} tabIndex={state.nativeInputs?-1:undefined} aria-hidden={state.nativeInputs||undefined} aria-label="Search text or filenames" placeholder="Search transfers" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')close();}}/><button className="search-clear-close" aria-label="Clear and close search" onClick={close}><X size={15}/></button></div></div>}
    </header>{state.error?<div className="error-banner"><span>{state.error}</span><button onClick={()=>void act('retrySave')}>Retry</button></div>:state.restoring?<div className="connection-banner">Restoring your transfersÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦</div>:!state.online?<div className="connection-banner">Offline ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· sends will wait here</div>:null}</div>
    <main className="conversation" ref={feed} aria-label="Transfers"><div ref={rows}>
      {!records.length&&<div className="empty-chat"><BrandMark size={58}/><h2>{query?'No transfers found':'Your next thing goes here.'}</h2><p>{query?'Try another word or filename.':'A quick note, a photo, or the file you need on your laptop.'}</p></div>}
      {records.map((r,i)=><div key={r.id}>{(!i||new Date(r.createdAt).toDateString()!==new Date(records[i-1].createdAt).toDateString())&&<div className="date-divider">{dayLabel(r.createdAt)}</div>}
        <MessageView inlineVideoID={state.inlineVideoID} inlineVideoLoading={state.inlineVideoLoading} nativeMenus={!!state.nativeMenus} record={r} deviceID={state.deviceID} notify={notify} act={act} openMenu={openMenu}/></div>)}
    </div></main>
    {state.loadingHistory&&<div className="ios-history-loading" role="status"><LoaderCircle size={14}/>Loading older messages...</div>}
    <footer className="composer-area" ref={footer}><JumpButton nativeBars={!!state.nativeBars} visible={away&&!arrowDismissed} jump={()=>jumpToLatest()}/><div className="composer">
      {!!state.staged.length&&<div className="staged-attachments">{state.staged.map(f=><div className="staged-file" key={f.id}><FileText size={16}/><div>{f.name}<small>{bytes(f.size)}</small></div><button aria-label={`Remove ${f.name}`} onClick={()=>void act('unstage',{id:f.id})}><X size={15}/></button></div>)}</div>}
      <div className="composer-row" aria-hidden={state.nativeBars||undefined}><div className="ios-attach-wrap"><button className="attach-button" aria-label="Attach photos or files" aria-expanded={menu} disabled={state.busy||state.restoring} onClick={()=>setMenu(!menu)}><Plus size={23}/></button>
      {menu&&<><div className="ios-menu-dismiss" onClick={()=>setMenu(false)}/><div className="ios-attachment-menu pointer-menu" role="menu">{([['photos','Photo library',ImageIcon],['files','Choose files',Folder],['camera','Take photo',Camera]] as const).map(([action,label,Icon])=><button role="menuitem" key={String(action)} onClick={()=>{setMenu(false);void act(String(action));}}>{typeof Icon!=='string'&&<Icon size={18}/>}<span>{String(label)}</span></button>)}</div></>}
      </div><textarea ref={textarea} readOnly={!!state.nativeInputs} tabIndex={state.nativeInputs?-1:undefined} aria-hidden={state.nativeInputs||undefined} aria-label="Message" placeholder="Paste text, a link, or drop a file" value={draft} rows={1} maxLength={32000} disabled={state.restoring} onChange={e=>changeDraft(e.target.value)} onFocus={()=>void act('active')} onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();for(const file of Array.from(e.clipboardData.files)){if(file.size>20*1024*1024){notify('Use + to attach this original file.');continue;}const reader=new FileReader();reader.onload=()=>void act('paste',{data:String(reader.result).split(',')[1],mime:file.type,name:file.name});reader.readAsDataURL(file);}}}}/>
      <button className="send-button" aria-label="Send message" aria-hidden={state.nativeInputs||undefined} tabIndex={state.nativeInputs?-1:undefined} onPointerDown={e=>e.preventDefault()} disabled={state.busy||state.restoring||(!draft.trim()&&!state.staged.length)} onClick={()=>void send()}>{state.busy?<LoaderCircle size={19}/>:<Send size={19}/>}</button></div>
    </div></footer>{itemMenu&&<ItemMenu target={itemMenu} close={()=>setItemMenu(null)} invoke={native} notify={notify}/>} {(toast||state.notice)&&<div className="toast" role="status">{toast||state.notice}</div>}
  </div></div>;
}
type Action=(action:string,args?:Record<string,unknown>)=>Promise<unknown>;
function JumpButton({visible,jump,nativeBars}:{nativeBars:boolean;visible:boolean;jump:()=>void}){
  const [mounted,setMounted]=useState(visible),[pressed,setPressed]=useState(false);
  const releaseTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),show=visible||pressed;
  useEffect(()=>()=>clearTimeout(releaseTimer.current),[]);
  useLayoutEffect(()=>{
    if(show){setMounted(true);return;}
    const timer=setTimeout(()=>setMounted(false),matchMedia('(prefers-reduced-motion: reduce)').matches?0:180);
    return()=>clearTimeout(timer);
  },[show]);
  if(!mounted&&!show)return null;
  // Activate only after the tap completes. Hiding/disabling the hit target on
  // pointer-down lets iOS deliver the remaining tap to an image underneath.
  return <button className={`icon-button jump-to-bottom ${show?'':'is-leaving'}`} aria-label="Scroll to latest messages" aria-hidden={nativeBars||!show||undefined} tabIndex={!nativeBars&&show?0:-1} disabled={!show} onAnimationEnd={()=>{if(!show)setMounted(false);}} onPointerDown={event=>{event.stopPropagation();if(event.button===0&&visible){clearTimeout(releaseTimer.current);setPressed(true);event.currentTarget.setPointerCapture(event.pointerId);}}} onPointerUp={event=>{event.stopPropagation();releaseTimer.current=setTimeout(()=>setPressed(false),350);}} onPointerCancel={()=>{clearTimeout(releaseTimer.current);setPressed(false);}} onClick={event=>{event.preventDefault();event.stopPropagation();clearTimeout(releaseTimer.current);setPressed(false);if(show)jump();}}><ArrowDown size={21}/></button>;
}
function Tools({text,file,act,notify,more}:{text?:string;file?:Attachment;act:Action;notify:(value:string)=>void;more:()=>void}){
  const [copied,setCopied]=useState(false),[busy,setBusy]=useState(false);
  const run=async(action:string)=>{setBusy(true);try{await native(action,file?{id:file.id}:{text});if(action==='copyText'||action==='copyImage'){setCopied(true);notify(file?'Image copied':'Copied');setTimeout(()=>setCopied(false),1200);}}catch(e){notify((e as Error).message);}finally{setBusy(false);}};
  return <div className="card-tools" role="group" aria-label={file?`Actions for ${file.name}`:'Message actions'}>
    {(!file||file.mimeType.startsWith('image/'))&&<button className="tool" aria-label={file?`Copy image ${file.name}`:'Copy message'} disabled={busy} onClick={()=>void run(file?'copyImage':'copyText')}>{copied?<Check size={16}/>:<Copy size={16}/>}</button>}
    {file&&<button className="tool" aria-label={file.mimeType.startsWith('image/')?'Save image to Photos':`Download ${file.name}`} disabled={busy} onClick={()=>void run(file.mimeType.startsWith('image/')?'savePhoto':'download')}><ArrowDownToLine size={16}/></button>}
    <button className="tool" aria-label={file?`Share ${file.name}`:'Share message'} disabled={busy} onClick={()=>void run(file?'shareFile':'shareText')}><Share2 size={16}/></button>
    <button className="tool ios-more" aria-label={file?'File actions':'Message actions'} onClick={more}><MoreHorizontal size={16}/></button>
  </div>;
}
function MessageView({record:r,deviceID,act,notify,openMenu,nativeMenus,inlineVideoID,inlineVideoLoading}:{inlineVideoID?:string;inlineVideoLoading?:boolean;nativeMenus:boolean;record:NativeRecord;deviceID:string;act:Action;notify:(value:string)=>void;openMenu:OpenMenu}){
  const single=r.attachments.length===1?r.attachments[0]:undefined;
  const hold=useItemHold(r,r.text?undefined:single,openMenu,!nativeMenus);
  const more=()=>{const node=document.getElementById(`message-${r.id}`)!.querySelector<HTMLElement>('.message-content')!;openMenu({record:r,file:single,node,dx:node.clientWidth-24,dy:20});};
  return <article id={`message-${r.id}`} data-message-id={r.id} tabIndex={0} aria-haspopup="menu" {...hold} className={`transfer-message ${r.sender.deviceId===deviceID?'own-message':''}`}>
    <div data-record-id={r.id} data-file-id={!r.text?single?.id:undefined} className={`message-content ${single?(/^(image|video)\//.test(single.mimeType)?'ios-single-photo':'ios-single-file'):''}`}>
      <div className="ios-message-header"><div className="message-meta">{r.sender.deviceId===deviceID&&<strong>You</strong>}<time>{new Date(r.createdAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</time>{r.status==='sent'&&<span className="delivery-sent message-saved" title="Saved to Drive"><CloudCheck size={13}/></span>}</div>
      {single?<Tools file={single} act={act} notify={notify} more={more}/>:!!r.text&&<Tools text={r.text} act={act} notify={notify} more={more}/>}</div>
      {!!r.text&&<TransferText text={r.text} open={url=>void act('openURL',{url})}/>}
      {!!r.attachments.length&&<div className="attachment-list">{r.attachments.map(f=><AttachmentView key={f.id} activeVideo={inlineVideoID===f.id} loadingVideo={inlineVideoID===f.id&&inlineVideoLoading} file={f} record={r} nativeMenus={nativeMenus} act={act} notify={notify} openMenu={openMenu} headerTools={!!single}/>)}</div>}
      {r.status!=='sent'&&<div className={`delivery-status delivery-${r.status}`}>{r.error||(r.progress!==undefined?`Uploading ${Math.round(r.progress*100)}%`:'Queued ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· waiting to upload')}{r.error&&<button onClick={()=>void act('retry',{id:r.id})}>Retry</button>}</div>}
      {r.progress!==undefined&&<progress className="transfer-progress" value={r.progress} max={1}/>}
    </div>
  </article>;
}
function AttachmentView({file,record,act,notify,openMenu,headerTools=false,nativeMenus,activeVideo=false,loadingVideo=false}:{activeVideo?:boolean;loadingVideo?:boolean;nativeMenus:boolean;file:Attachment;record:NativeRecord;act:Action;notify:(value:string)=>void;openMenu:OpenMenu;headerTools?:boolean}){
  const image=file.mimeType.startsWith('image/'),video=file.mimeType.startsWith('video/'),[failed,setFailed]=useState(false);
  const hold=useItemHold(record,file,openMenu,!nativeMenus);
  const more=()=>{const node=document.getElementById(`attachment-${file.id}`)!;openMenu({record,file,node,dx:node.clientWidth-24,dy:16});};
  return <div id={`attachment-${file.id}`} data-record-id={record.id} data-file-id={file.id} className={`attachment ${image||video?'photo-attachment':''} ${video?'video-attachment':''}`} {...hold}>
    {!headerTools&&<div className="ios-attachment-header"><Tools file={file} act={act} notify={notify} more={more}/></div>}
    {image&&(failed?<button className="photo-unavailable" onClick={()=>void act('preview',{id:file.id})}>Open original image</button>:<button className="photo-preview" aria-label={`View ${file.name}`} onClick={()=>void act('preview',{id:file.id})}><img src={`riilay-media://preview/${encodeURIComponent(file.id)}`} alt={file.name} loading="lazy" onError={()=>setFailed(true)}/></button>)}
    {video&&<button className="photo-preview video-preview" data-video-id={file.id} aria-label={`${activeVideo?(loadingVideo?'Loading':'Expand'):'Play'} ${file.name}`} aria-busy={loadingVideo||undefined} onClick={()=>void act('videoInline',{id:file.id})}>{failed?<div className="video-placeholder"><Film size={30}/><span>Video</span></div>:<img src={`riilay-media://preview/${encodeURIComponent(file.id)}`} alt="" loading="lazy" onError={()=>setFailed(true)}/>}{(!activeVideo||loadingVideo)&&<span className="video-play">{loadingVideo?<LoaderCircle className="video-spinner" size={25}/>:<Play size={25}/>}</span>}</button>}
    {!image&&!video&&<button className="file-row" aria-label={`Preview ${file.name}`} onClick={()=>void act('preview',{id:file.id})}><div className="file-icon"><FileText size={19}/></div><div className="file-copy"><strong>{file.name}</strong><small>{bytes(file.size)}</small></div></button>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
