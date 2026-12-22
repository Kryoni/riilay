import {Search,X} from 'lucide-react';
export function RecentFileSearch({query,change}:{query:string;change:(value:string)=>void}){
  return <div className="recent-file-search"><Search size={15} aria-hidden="true"/><input type="search" aria-label="Search recent files" placeholder="Search filenames" value={query} onChange={event=>change(event.target.value)} onKeyDown={event=>{if(event.key==='Escape'&&query){event.stopPropagation();change('');}}}/>{query&&<button aria-label="Clear recent files search" onClick={()=>change('')}><X size={15}/></button>}</div>;
}
