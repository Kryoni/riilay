import { ArrowLeftRight, ArrowUpRight, ChevronDown, Cloud, FileText, Image, Laptop, Paperclip, Plus, Settings, ShieldCheck, Smartphone } from 'lucide-react';
import type { Attachment, Message } from '../src/types';
import type { WebState } from './service';
interface Props { state: WebState; home: () => void; settings: () => void; attach: () => void; disabled: boolean }
export function DesktopChrome({ state, home, settings, attach, disabled }: Props) {
  const name = state.profile?.name || (state.mode === 'local' ? 'Local demo' : 'Your account');
  const initials = name.split(/[ @]/).filter(Boolean).slice(0,2).map(word => word[0]).join('').toUpperCase();
  return <>
    <div className="desktop-titlebar"><span><ArrowLeftRight size={14}/>riilay</span><small>Your transfer space</small><span className="desktop-web-tag">WEB</span></div>
    <nav className="desktop-rail" aria-label="Workspace">
      <button className="desktop-space selected" aria-label="Your transfers" onClick={home}><ArrowLeftRight size={29}/></button><div className="desktop-rail-rule"/>
      <a className="desktop-space" aria-label={state.driveFolderId ? 'Open your riilay folder' : 'Open Google Drive'} title={state.driveFolderId ? 'Open your riilay folder' : 'Open Google Drive'} href={state.driveFolderId ? `https://drive.google.com/drive/folders/${state.driveFolderId}` : 'https://drive.google.com/drive/my-drive'} target="_blank" rel="noopener noreferrer"><Cloud size={23}/></a>
      <button className="desktop-rail-settings" aria-label="Connection settings" title="Connection settings" onClick={settings}><Settings size={23}/></button>
    </nav>
    <aside className="desktop-sidebar" aria-label="Personal space">
      <button className="desktop-space-heading" onClick={settings}><span>riilay</span><ChevronDown size={16}/></button>
      <div className="desktop-sidebar-scroll">
        <div className="desktop-section-label"><ChevronDown size={11}/>Direct Messages<button aria-label="Attach a file" disabled={disabled} onClick={attach}><Plus size={16}/></button></div>
        <nav className="desktop-channels" aria-label="Conversations"><button className="selected" onClick={home}><ArrowLeftRight size={20}/><span>My devices</span></button></nav>
        <div className="desktop-section-label devices-label"><ChevronDown size={11}/>YOUR DEVICES</div>
        <div className="desktop-device"><Laptop size={19}/><div><strong>Windows</strong><small>{state.device.platform === 'windows' ? 'This browser' : 'Desktop app or website'}</small></div></div>
        <div className="desktop-device"><Smartphone size={19}/><div><strong>iPhone</strong><small>{state.device.platform === 'iphone' ? 'This browser' : 'Home Screen web app'}</small></div></div>
      </div>
      <button className="desktop-account" aria-label={`Account settings for ${name}`} onClick={settings}><span className="desktop-avatar">{initials}<i className={state.authReady ? 'connected' : ''}/></span><span><strong>{name}</strong><small>{state.mode === 'local' ? 'Stored on this device' : state.authReady ? 'Google connected' : state.profile ? 'Reconnect Google' : 'Connect Google'}</small></span><Settings size={17}/></button>
    </aside>
  </>;
}
export function DesktopDetails({ state, openFile, shown }: { state: WebState; openFile: (message: Message, file: Attachment) => void; shown: boolean }) {
  const recent = [...state.messages].reverse().flatMap(message => message.attachments.map(file => ({ message, file }))).slice(0,4);
  return <aside className={`desktop-details ${shown ? '' : 'details-hidden'}`} aria-label="Your space">
    <div className="desktop-details-heading">My devices<ShieldCheck size={15}/></div>
    <div className="desktop-details-scroll"><div className="desktop-space-card"><span><ArrowLeftRight size={29}/></span><strong>My devices</strong><small>{state.profile?.email || 'Your personal conversation'}</small></div>
      <div className="desktop-section-label">YOUR DEVICES</div>
      <div className="desktop-detail-device"><span><Laptop size={22}/></span><div><strong>Windows laptop</strong><small>{state.device.platform === 'windows' ? 'This browser' : 'Desktop app or website'}</small></div>{state.device.platform === 'windows' && <b>YOU</b>}</div>
      <div className="desktop-detail-device"><span><Smartphone size={22}/></span><div><strong>iPhone</strong><small>{state.device.platform === 'iphone' ? 'This browser' : 'Home Screen web app'}</small></div>{state.device.platform === 'iphone' && <b>YOU</b>}</div>
      <p className="desktop-wait-note">Your phone can be off when you send. Transfers wait in Drive until you open riilay.</p>
      <div className="desktop-section-label recent-label">RECENT FILES<span>{String(recent.length).padStart(2,'0')}</span></div>
      {recent.length ? <div className="desktop-recent">{recent.map(({ message, file }) => <button key={file.id} onClick={() => openFile(message,file)}><span>{file.mimeType.startsWith('image/') ? <Image size={19}/> : <FileText size={19}/>}</span><strong>{file.name}</strong><ArrowUpRight size={13}/></button>)}</div> : <div className="desktop-recent-empty"><Paperclip size={23}/><p>No files yet</p></div>}
      <div className="desktop-privacy"><ShieldCheck size={18}/><div><strong>Private Google Drive storage</strong><p>Files stay in your Google account. No public file links are created.</p></div></div>
    </div><div className="desktop-details-footer">RELAY<span>WEB APP</span></div>
  </aside>;
}
