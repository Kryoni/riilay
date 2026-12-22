import {useEffect,useRef,useState} from 'react';
import {FileText,Image} from 'lucide-react';
import type {Attachment} from './types';
import {isImageAttachment} from './imageFormats';

export function RecentFileIcon({file,preview}:{file:Attachment;preview:(id:string)=>Promise<string|null>}) {
  const node=useRef<HTMLDivElement>(null);
  const [url,setUrl]=useState<string|null>(null);
  const photo=isImageAttachment(file);
  useEffect(()=>{
    setUrl(null);if(!photo||!node.current)return;
    let active=true,owned:string|null=null;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting))return;
      observer.disconnect();
      void preview(file.id).then(value=>{
        owned=value;if(active)setUrl(value);
        else if(value?.startsWith('blob:'))URL.revokeObjectURL(value);
      }).catch(()=>{});
    },{rootMargin:'50px'});
    observer.observe(node.current);
    return()=>{active=false;observer.disconnect();if(owned?.startsWith('blob:'))URL.revokeObjectURL(owned);};
  },[file.id,photo,preview]);
  return <div className="recent-file-icon" ref={node}>{photo?url?<img className="recent-photo-thumbnail" src={url} alt="" onError={()=>setUrl(null)}/>:<Image size={21}/>:<FileText size={21}/>}</div>;
}
