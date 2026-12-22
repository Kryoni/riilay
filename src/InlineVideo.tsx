import {useEffect,useRef,useState} from 'react';
import {Maximize2,Play,LoaderCircle,Video} from 'lucide-react';
import type {Attachment} from './types';

// Loading is deliberate: scrolling past videos must not download whole clips.
export function InlineVideo({file,load,download}:{file:Attachment;load:(id:string)=>Promise<string|null>;download:(id:string)=>Promise<void>}){
  const [url,setUrl]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const player=useRef<HTMLVideoElement>(null),alive=useRef(true),owned=useRef<string|null>(null);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(owned.current?.startsWith('blob:'))URL.revokeObjectURL(owned.current);};},[]);
  useEffect(()=>{
    const video=player.current;if(!video)return;
    const pauseWhenHidden=()=>{if(document.hidden)video.pause();};
    const observer=new IntersectionObserver(entries=>{if(!entries[0]?.isIntersecting&&!document.fullscreenElement&&!(video as HTMLVideoElement&{webkitDisplayingFullscreen?:boolean}).webkitDisplayingFullscreen)video.pause();});
    observer.observe(video);document.addEventListener('visibilitychange',pauseWhenHidden);
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',pauseWhenHidden);};
  },[url]);
  const play=async()=>{
    if(busy)return;setBusy(true);setError('');
    try{const value=await load(file.id);if(!value)throw new Error('This video cannot be previewed here.');if(!alive.current){if(value.startsWith('blob:'))URL.revokeObjectURL(value);return;}owned.current=value;setUrl(value);}
    catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'This video could not load.');}
    finally{if(alive.current)setBusy(false);}
  };
  const fullscreen=async()=>{
    const video=player.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;
    try{if(video?.requestFullscreen)await video.requestFullscreen();else if(video?.webkitEnterFullscreen)video.webkitEnterFullscreen();else setError('Use the video player’s full-screen control.');}catch{setError('Use the video player’s full-screen control.');}
  };
  return <div className="inline-video">
    {url?<><video ref={player} src={url} controls playsInline autoPlay preload="auto" aria-label={`Video ${file.name}`} onLoadedData={()=>{void player.current?.play().catch(()=>{});}} onError={()=>setError('This browser cannot play this video format. Use Download to open it in another player.')}/><button className="video-fullscreen" aria-label={`Full screen ${file.name}`} onClick={()=>void fullscreen()}><Maximize2 size={17}/><span>Full screen</span></button></>:<button className="video-start" aria-label={`Play ${file.name}`} disabled={busy} onClick={()=>void play()}><Video size={30}/><span className="video-play-symbol">{busy?<LoaderCircle size={25}/>:<Play size={25}/>}</span><span>{busy?'Loading video…':'Play video'}</span></button>}
    {error&&<div className="video-error" role="status"><p>{error}</p><button onClick={()=>void download(file.id)}>Download / open video</button>{!url&&<button disabled={busy} onClick={()=>void play()}>Try again</button>}</div>}
  </div>;
}
