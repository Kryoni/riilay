import { BrandIcon, BrandMark, BrandWordmark } from '../src/Brand';
import { useEffect, useRef } from 'react';
import { ArrowLeftRight, FileText, Search, Settings, RefreshCw, Plus, Send } from 'lucide-react';
import { useWebTheme } from './useWebTheme';

export function GateDissolve() {
  return <div className="gate-dissolve" inert aria-hidden="true"><div className="gate-card"><div className="gate-logo"><BrandIcon size={58}/></div><h1><BrandWordmark/></h1><p className="gate-description">Send text, photos, and files between your iPhone and Windows PC.</p><img src="/branding/google-signin-light.svg" width="180" height="40" alt=""/><p className="gate-privacy">Google sign-in identifies your account. Drive access saves and retrieves your transfers, limited to files riilay creates or you authorize.</p><div className="gate-links"><span>Privacy Policy</span><span>·</span><span>Terms</span></div></div></div>;
}

export function SignInGate({ checking, busy, error, signIn }: { checking: boolean; busy: boolean; error: string; signIn: () => void }) {
  useWebTheme();
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const element=card.current;
    if(!element)return;
    const items=()=>Array.from(element.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]'));
    (checking ? element : items()[0] || element).focus();
    const trap=(event:KeyboardEvent)=>{
      if(event.key!=='Tab')return;
      const targets=items();
      if(!targets.length){event.preventDefault();element.focus();return;}
      event.preventDefault();
      const index=targets.indexOf(document.activeElement as HTMLElement);
      targets[(index+(event.shiftKey?-1:1)+targets.length)%targets.length].focus();
    };
    element.addEventListener('keydown',trap);
    return()=>element.removeEventListener('keydown',trap);
  },[checking,busy]);
  return <>
    <div className="web-shell gate-placeholder" inert aria-hidden="true" data-placeholder="true">
      <div className="workspace-nav"><div className="compact-brand"><div className="relay-logo-tile"><BrandMark size={32}/></div><div className="compact-name"><h1><BrandWordmark/></h1><small>Your transfer space</small></div></div><div className="placeholder-actions"><span><Search size={18}/>Search</span><span><RefreshCw size={18}/>Refresh</span><span><Settings size={18}/>Settings</span></div></div>
      <div className="web-chat"><div className="placeholder-top"><BrandIcon size={28}/>riilay</div><div className="placeholder-conversation"><div className="message-content"><small>9:41 AM</small><p>A thought for later.</p><small>Saved to Drive</small></div><div className="message-content placeholder-own"><small>You · 9:42 AM</small><p>Ready on your other device.</p></div><div className="message-content"><FileText size={22}/><p>Weekend notes.txt</p><small>12 KB · Saved to Drive</small></div></div><div className="composer placeholder-composer"><Plus size={23}/><span>Paste text, a link, or drop a file</span><Send size={19}/></div></div>
    </div>
    <div className="gate"><section className="gate-card" ref={card} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="gate-title" aria-describedby="gate-description">
      <div className="gate-logo"><BrandIcon size={58}/></div><h1 id="gate-title"><BrandWordmark/></h1><p id="gate-description">Send text, photos, and files between your iPhone and Windows PC.</p>
      <button className="google-signin" aria-label="Sign in with Google" aria-busy={busy || checking} disabled={busy || checking} onClick={signIn}><img src="/branding/google-signin-light.svg" width="180" height="40" alt="Sign in with Google"/></button>
      {(checking || busy) && <p className="gate-progress" role="status">{checking?'Checking your sign-in…':'Opening Google…'}</p>}
      {error && <p className="gate-error" role="alert">{error}</p>}
      <p className="gate-privacy">Google sign-in identifies your account. Drive access saves and retrieves your transfers, limited to files riilay creates or you authorize.</p><div className="gate-links"><a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a><span>·</span><a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a></div>
    </section></div>
  </>;
}
