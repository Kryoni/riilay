import {useEffect,useRef,useState} from 'react';
import {Globe,Play} from 'lucide-react';
import {publicUrl} from '../desktop/preview-url.mjs';
export interface LinkPreviewData {title:string;description:string;site:string;provider:string;image?:string;favicon?:string}
const key='riilay-link-previews';
export const previewsEnabled=()=>{try{return localStorage.getItem(key)!=='disabled';}catch{return true;}};
export function setPreviewsEnabled(enabled:boolean){try{localStorage.setItem(key,enabled?'enabled':'disabled');}catch{}if(!enabled)clearLinkPreviewCache();window.dispatchEvent(new Event('riilay-previews'));}
export function usePreviewsEnabled(){const [enabled,setEnabled]=useState(previewsEnabled);useEffect(()=>{const update=()=>setEnabled(previewsEnabled());window.addEventListener('storage',update);window.addEventListener('riilay-previews',update);return()=>{window.removeEventListener('storage',update);window.removeEventListener('riilay-previews',update);};},[]);return enabled;}
const cache=new Map<string,{until:number;task:Promise<LinkPreviewData|null>}>();
export function clearLinkPreviewCache(){cache.clear();}
function load(url:string){
  try{url=publicUrl(url).href;}catch{return Promise.resolve(null);}
  const existing=cache.get(url);if(existing&&existing.until>Date.now())return existing.task;
  const task=(async()=>{
    try{
      const result=window.relay?.linkPreview?await window.relay.linkPreview(url):await fetch('/api/link-preview',{method:'POST',headers:{'Content-Type':'application/json','X-Riilay-Preview':'1'},body:JSON.stringify({url}),cache:'no-store',signal:AbortSignal.timeout(15000)}).then(async response=>{if(!response.ok)throw Error('No preview');return response.json();});
      if(typeof result.title!=='string'||typeof result.site!=='string')return null;
      const safe=(value:unknown)=>typeof value==='string'&&(value.startsWith('/api/link-image?key=')||value.startsWith('https://dawn-feather-b084.ethan-831.workers.dev/api/link-image?key='))?value:undefined;
      return {title:result.title.slice(0,240),description:String(result.description||'').slice(0,400),site:result.site.slice(0,200),provider:String(result.provider||'').slice(0,40),image:safe(result.image),favicon:safe(result.favicon)};
    }catch{return null;}
  })();
  if(cache.size>=160)cache.delete(cache.keys().next().value!);cache.set(url,{until:Date.now()+5*60*1000,task});return task;
}
export function LinkPreviewSettings(){const enabled=usePreviewsEnabled();return <section className="settings-section link-preview-settings"><h3>Link previews</h3><label className="preview-toggle"><input type="checkbox" checked={enabled} onChange={event=>setPreviewsEnabled(event.target.checked)}/>Show website and YouTube previews</label><p className="settings-hint">Sends visible link URLs to riilay’s Cloudflare preview service and the linked websites to fetch titles, icons, and images. Google tokens and other message text are not sent. This choice applies to this device.</p></section>;}
export function RichLink({url,open}:{url:URL;open?:(url:string)=>void}){
  const enabled=usePreviewsEnabled(),container=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(false),[data,setData]=useState<LinkPreviewData|null>(null),[loading,setLoading]=useState(false),[iconFailed,setIconFailed]=useState(false),[imageFailed,setImageFailed]=useState(false);
  useEffect(()=>{const node=container.current;if(!node)return;const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'100px'});observer.observe(node);return()=>observer.disconnect();},[]);
  useEffect(()=>{let active=true;if(!visible||!enabled){setData(null);setLoading(false);return;}setLoading(true);setIconFailed(false);setImageFailed(false);void load(url.href).then(result=>{if(active){setData(result);setLoading(false);}});return()=>{active=false;};},[url.href,visible,enabled]);
  const content=<><div className="rich-link-heading"><span className="link-symbol">{data?.favicon&&!iconFailed?<img src={data.favicon} alt="" referrerPolicy="no-referrer" onError={()=>setIconFailed(true)}/>:<Globe size={20}/>}</span><span className="rich-link-copy"><small>{data?.provider||url.hostname.replace(/^www\./,'')}</small><strong>{data?.title||url.hostname.replace(/^www\./,'')}</strong>{data?.description&&<span className="rich-link-description">{data.description}</span>}<span className="rich-link-url">{url.href}</span></span></div>{data?.image&&!imageFailed&&<div className="rich-link-image"><img src={data.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/>{data.provider==='YouTube'&&<span className="rich-link-play" aria-hidden="true"><Play size={25} fill="currentColor"/></span>}</div>}</>;
  return <div className="rich-link-container" ref={container}>{open?<button className={`link-card rich-link-card ${data?.provider==='YouTube'?'youtube-preview':''}`} onClick={()=>open(url.href)}>{content}</button>:<a className={`link-card rich-link-card ${data?.provider==='YouTube'?'youtube-preview':''}`} href={url.href} target="_blank" rel="noopener noreferrer">{content}</a>}{loading&&<small className="link-preview-loading" role="status">Loading preview…</small>}</div>;
}
