import { BrandMark, BrandWordmark } from '../src/Brand';
import { useEffect, useRef } from 'react';
import { ArrowLeftRight, Check, Cloud, Moon, RefreshCw, Search, Settings, Sun, X } from 'lucide-react';
import type { WebState } from './service';
import { RecentFiles } from './RecentFiles';
import type { Attachment, Message } from '../src/types';
import { Files } from 'lucide-react';

interface Props {
  wide: boolean; state: WebState; status: string; busy: boolean; dark: boolean;
  searching: boolean; query: string;
  search: (open: boolean) => void; changeQuery: (query: string) => void;
  settings: () => void;
  openFile: (message:Message,file:Attachment)=>void; recent:()=>void;
}
export function Header(props: Props) {
  const input = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (props.searching) input.current?.focus(); }, [props.searching, props.wide]);
  const closeSearch = () => { props.search(false); props.changeQuery(''); searchButton.current?.focus(); };
  return <header data-connection-status={props.status} className={props.wide ? 'workspace-nav' : 'app-header compact-header unified-header'}>
    <div className="compact-brand"><div className="relay-logo-tile"><BrandMark size={32}/></div><div className="compact-name"><h1><BrandWordmark/></h1></div></div>
    <div className="header-controls"><nav className="workspace-actions" aria-label="riilay controls">
      <button ref={searchButton} className="icon-button" aria-label={props.searching ? 'Close search' : 'Search transfers'} aria-expanded={props.searching} onClick={() => props.searching ? closeSearch() : props.search(true)}><Search size={19}/><span>Search</span></button>
      {props.searching && props.wide && <div className="workspace-search"><div className="search-input-wrap"><input ref={input} aria-label="Search text or filenames" placeholder="Search transfers" value={props.query} onChange={event => props.changeQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') closeSearch(); }}/><button className="search-clear-close" aria-label="Clear and close search" title="Clear and close search" onClick={closeSearch}><X size={15}/></button></div></div>}
      <button className="icon-button" aria-label="Settings" onClick={props.settings}><Settings size={19}/><span>Settings</span></button>
      {!props.wide && <button className="icon-button" aria-label="Recent files" onClick={props.recent}><Files size={19}/></button>}
    </nav>
    
    </div>
    {props.searching&&!props.wide&&<div className="workspace-search compact-search-row"><div className="search-input-wrap"><input ref={input} aria-label="Search text or filenames" placeholder="Search transfers" value={props.query} onChange={event=>props.changeQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Escape')closeSearch();}}/><button className="search-clear-close" aria-label="Clear and close search" title="Clear and close search" onClick={closeSearch}><X size={15}/></button></div></div>}
    {props.wide && <RecentFiles state={props.state} open={props.openFile} sidebar/>}
  </header>;
}
