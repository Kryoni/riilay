import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent,type MouseEvent,type KeyboardEvent} from 'react';
import {ArrowDownToLine,Copy,ExternalLink,Film,Folder,Image as ImageIcon,Share2,Trash2,X} from 'lucide-react';
import type {Attachment,Message} from '../src/types';
export interface MenuTarget {record:Message;file?:Attachment;node:HTMLElement;dx:number;dy:number}
export type OpenMenu=(target:MenuTarget)=>void;
const bytes=(n:number)=>n<1000?`${n} B`:`${(n/1000**Math.min(4,Math.floor(Math.log10(n)/3))).toFixed(1)} ${['B','kB','MB','GB','TB'][Math.min(4,Math.floor(Math.log10(n)/3))]}`;
export function useItemHold(record:Message,file:Attachment|undefined,open:OpenMenu,enabled=true){
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),point=useRef<{x:number;y:number}|null>(null),blockClick=useRef(false);
  const cancel=()=>{clearTimeout(timer.current);timer.current=undefined;point.current=null;};
  useEffect(()=>cancel,[record.id,file?.id]);
  const show=(node:HTMLElement,x:number,y:number)=>{const r=node.getBoundingClientRect();blockClick.current=true;open({record,file,node,dx:x-r.left,dy:y-r.top});};
  return {
    onPointerDown:(event:PointerEvent<HTMLElement>)=>{
      event.stopPropagation();cancel();blockClick.current=false;
      if(!enabled||event.button!==0||(event.target as HTMLElement).closest('.card-tools'))return;
      const node=event.currentTarget,x=event.clientX,y=event.clientY;point.current={x,y};
      timer.current=setTimeout(()=>{timer.current=undefined;show(node,x,y);},500);
    },
    onPointerMove:(event:PointerEvent<HTMLElement>)=>{if(point.current&&Math.hypot(event.clientX-point.current.x,event.clientY-point.current.y)>10)cancel();},
    onPointerUp:cancel,onPointerCancel:cancel,
    onClickCapture:(event:MouseEvent<HTMLElement>)=>{if(blockClick.current){event.preventDefault();event.stopPropagation();blockClick.current=false;}},
    onContextMenu:(event:MouseEvent<HTMLElement>)=>{event.preventDefault();event.stopPropagation();cancel();if(enabled)show(event.currentTarget,event.clientX,event.clientY);},
    onKeyDown:(event:KeyboardEvent<HTMLElement>)=>{if(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey){event.preventDefault();event.stopPropagation();const r=event.currentTarget.getBoundingClientRect();show(event.currentTarget,r.left+r.width/2,r.top+20);}},
  };
}
export function ItemMenu({target,close,invoke,notify}:{target:MenuTarget;close:()=>void;invoke:(action:string,args?:Record<string,unknown>)=>Promise<unknown>;notify:(value:string)=>void}){
  const menu=useRef<HTMLDivElement>(null),[position,setPosition]=useState<{left:number;top:number}|null>(null);
  useLayoutEffect(()=>{
    const place=()=>{
      if(!target.node.isConnected){close();return;}
      const r=target.node.getBoundingClientRect(),box=menu.current!.getBoundingClientRect(),root=getComputedStyle(document.documentElement);
      const safeTop=parseFloat(root.getPropertyValue('--native-safe-top'))||0,safeBottom=parseFloat(root.getPropertyValue('--native-safe-bottom'))||0;
      const x=r.left+Math.min(target.dx,r.width),y=r.top+Math.min(target.dy,r.height);
      const left=Math.max(8,Math.min(x+8,innerWidth-box.width-8));
      const top=Math.max(safeTop+8,Math.min(y+8,innerHeight-safeBottom-box.height-8));
      setPosition({left,top});
    };
    place();const observer=new ResizeObserver(place);observer.observe(menu.current!);
    window.addEventListener('resize',place);const feed=document.querySelector('.conversation');feed?.addEventListener('scroll',place,{passive:true});
    const key=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape')close();};window.addEventListener('keydown',key);
    return()=>{observer.disconnect();window.removeEventListener('resize',place);feed?.removeEventListener('scroll',place);window.removeEventListener('keydown',key);};
  },[target]);
  const run=async(action:string,args:Record<string,unknown>)=>{close();try{await invoke(action,args);}catch(error){notify((error as Error).message);}};
  const {file,record}=target;
  return <><button className="ios-context-dismiss" aria-label="Dismiss item actions" onClick={close}/><div ref={menu} className="pointer-menu ios-item-menu" role="menu" aria-label={file?`Actions for ${file.name}`:'Message actions'} style={{left:position?.left??0,top:position?.top??0,visibility:position?'visible':'hidden'}}>
    <div className="panel-header">{file?.mimeType.startsWith('image/')&&<ImageIcon size={19}/>} {file?.mimeType.startsWith('video/')&&<Film size={19}/>}<h2>{file?.name||'Message'}{file&&/^(image|video)\//.test(file.mimeType)&&<small className="ios-image-details">{bytes(file.size)}</small>}</h2><button aria-label="Close item actions" onClick={close}><X size={17}/></button></div>
    {!file&&<><button role="menuitem" onClick={()=>void run('copyText',{text:record.text})}><Copy size={17}/>Copy text</button><button role="menuitem" onClick={()=>void run('shareText',{text:record.text})}><Share2 size={17}/>Share text</button></>}
    {file&&<>
      {file.mimeType.startsWith('image/')&&<><button role="menuitem" onClick={()=>void run('copyImage',{id:file.id})}><Copy size={17}/>Copy image</button><button role="menuitem" onClick={()=>void run('savePhoto',{id:file.id})}><ArrowDownToLine size={17}/>Save image to Photos</button></>}
      <button role="menuitem" onClick={()=>void run('download',{id:file.id})}><Folder size={17}/>Save to Files</button>
      <button role="menuitem" onClick={()=>void run('shareFile',{id:file.id})}><Share2 size={17}/>Share file</button>
      <button role="menuitem" onClick={()=>void run('openDrive',{id:file.id})}><ExternalLink size={17}/>Open in Google Drive</button>
      {!!record.text&&<><button role="menuitem" onClick={()=>void run('copyText',{text:record.text})}><Copy size={17}/>Copy message text</button><button role="menuitem" onClick={()=>void run('shareText',{text:record.text})}><Share2 size={17}/>Share message text</button></>}
    </>}
    <button role="menuitem" className="ios-delete-action" disabled={record.status!=='sent'} onClick={()=>void run('requestDelete',{recordID:record.id,...(file?{fileID:file.id}:{})})}><Trash2 size={17}/>{file?'Delete file':'Delete transfer'}</button>
  </div></>;
}
