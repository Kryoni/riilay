import {useRef} from 'react';
import { BrandMark, BrandWordmark } from './Brand';
import { ArrowLeftRight, Check, Cloud, RefreshCw, Search, Settings, X } from 'lucide-react';
import type { AppState } from './types';
import type { RefObject, ReactNode } from 'react';

export function DesktopNavigation({ state, status, compact, searching, query, search, changeQuery, input, refresh, settings, busy, children }: {
  state: AppState; status: string; compact: boolean; searching: boolean; query: string;
  search: (open: boolean) => void; changeQuery: (query: string) => void;
  input: RefObject<HTMLInputElement | null>; refresh: () => void; settings: () => void; busy: boolean; children?:ReactNode;
}) {
  const searchButton=useRef<HTMLButtonElement>(null);
  const closeSearch=()=>{search(false);changeQuery('');searchButton.current?.focus();};
  return <header data-connection-status={status} className={compact ? 'app-header compact-header unified-header' : 'workspace-nav'}>
    <div className="compact-brand"><div className="relay-logo-tile"><BrandMark size={32}/></div><div className="compact-name"><h1><BrandWordmark/></h1></div></div>
    <div className="header-controls"><nav className="workspace-actions" aria-label="riilay controls">
      <button ref={searchButton} className="icon-button" aria-label={searching ? 'Close search' : 'Search transfers'} aria-expanded={searching} onClick={() => { search(!searching); if (searching) changeQuery(''); }}><Search size={19}/><span>Search</span></button>
      {searching && <div className="workspace-search"><div className="search-input-wrap"><input ref={input} aria-label="Search transfers" placeholder="Search transfers" value={query} onChange={event => changeQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') closeSearch(); }}/><button className="search-clear-close" aria-label="Clear and close search" title="Clear and close search" onClick={closeSearch}><X size={15}/></button></div></div>}
      <button className="icon-button" aria-label="Refresh transfers" disabled={state.mode !== 'google' || state.syncing || busy} onClick={refresh}><RefreshCw size={18}/><span>Refresh</span></button>
      <button className="icon-button" aria-label="Settings" onClick={settings}><Settings size={19}/><span>Settings</span></button>
    </nav></div>
    {children}
  </header>;
}
