import {RecentFileIcon} from '../src/RecentFileIcon';
import {useState} from 'react';
import {RecentFileSearch} from '../src/RecentFileSearch';
import {relay} from './service';
const previewRecent=(id:string)=>relay.preview(id);
import type { Attachment, Message } from '../src/types';
import { dayLabel } from '../src/Design';
import type { WebState } from './service';
const size=(bytes:number)=>bytes<1024?`${bytes} B`:bytes<1024**2?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1024**2).toFixed(1)} MB`;
export function RecentFiles({state,open,sidebar=false}:{state:WebState;open:(message:Message,file:Attachment)=>void;sidebar?:boolean}) {
  const [query,setQuery]=useState('');
  const seen=new Set<string>();
  const recent=[...state.messages].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).flatMap(message=>message.attachments.map(file=>({message,file}))).filter(({file})=>{if(seen.has(file.id))return false;seen.add(file.id);return file.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());}).slice(0,20);
  return <section className={`settings-section settings-recent ${sidebar?'sidebar-recent':''}`} aria-label="Recent files"><div className="recent-heading"><h3>Recent files</h3><span>{recent.length}</span></div><RecentFileSearch query={query} change={setQuery}/><div className="recent-list">{recent.length?recent.map(({message,file})=><button className="recent-file" key={file.id} aria-label={`Open recent file ${file.name}`} onClick={()=>open(message,file)}><RecentFileIcon key={`${state.mode}:${state.profile?.id}:${file.id}`} file={file} preview={previewRecent}/><div><strong>{file.name}</strong><small>{size(file.size)} · {dayLabel(message.createdAt)}</small></div></button>):<p className="recent-empty">{query?'No files match this name.':'Files and photos you send or receive will appear here.'}</p>}</div></section>;
}
