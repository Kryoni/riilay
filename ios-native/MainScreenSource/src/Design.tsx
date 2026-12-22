import { useEffect, useMemo, useState } from 'react';
import { Globe, Laptop, Moon, Smartphone, Sun, SunMoon } from 'lucide-react';
import type { AppState, Message } from './types';
import {RichLink} from './LinkPreview';

type Theme = 'system' | 'light' | 'dark';
export function useRelayTheme() {
  const [theme, setTheme] = useState<Theme>(() => { try { const saved = localStorage.getItem('relay-appearance'); return saved === 'light' || saved === 'dark' ? saved : 'system'; } catch { return 'system'; } });
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { const media = matchMedia('(prefers-color-scheme: dark)'); const change = () => setSystemDark(media.matches); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, []);
  const dark = theme === 'dark' || theme === 'system' && systemDark;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d0f20' : '#eef0fb');
    try { localStorage.setItem('relay-appearance', theme); } catch { /* Appearance still works for this session. */ }
  }, [theme, dark]);
  return { theme, dark, setTheme, cycleTheme: () => setTheme(value => value === 'system' ? 'light' : value === 'light' ? 'dark' : 'system') };
}
export function ThemeButton({ theme, change }: { theme: Theme; change: () => void }) {
  return <button className="icon-button theme-button" aria-label="Change theme" title={`Theme: ${theme}. Click to change.`} onClick={change}>{theme === 'system' ? <SunMoon size={20}/> : theme === 'dark' ? <Moon size={20}/> : <Sun size={20}/>}</button>;
}
export function Aurora() { return <div className="aurora" aria-hidden="true"><i/><i/><i/></div>; }
export function DevicePresence({ state, connected }: { state: AppState; connected: boolean }) {
  const devices = useMemo(() => {
    const found = new Map<string, { id: string; name: string; phone: boolean; self: boolean }>();
    for (const message of [...state.messages].reverse()) {
      if (!found.has(message.sender.deviceId)) found.set(message.sender.deviceId, { id: message.sender.deviceId, name: message.sender.name, phone: message.sender.platform === 'iphone', self: false });
    }
    found.delete(state.device.id);
    return [{ id: state.device.id, name: state.device.name, phone: /iphone|phone|ipad/i.test(state.device.name), self: true }, ...found.values()].slice(0, 4);
  }, [state.messages, state.device.id, state.device.name]);
  return <div className="presence" aria-label="Your devices">{devices.map(device => <span key={device.id} className={`presence-device ${device.self && connected ? 'connected' : ''}`} title={`${device.name} · ${device.self ? connected ? 'This device · Connected to Drive' : 'This device' : 'Syncs when opened'}`}>{device.phone ? <Smartphone size={17}/> : <Laptop size={17}/>}<i/></span>)}</div>;
}
export function dayLabel(value: string) {
  const date = new Date(value), today = new Date(), yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString() ? 'Today' : date.toDateString() === yesterday.toDateString() ? 'Yesterday' : date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
}
export function TransferText({ text, open }: { text: string; open?: (url: string) => void }) {
  if (/^https?:\/\/\S+$/i.test(text.trim())) {
    try {
      const url = new URL(text.trim());
      return <RichLink url={url} open={open}/>;
    } catch { /* Render malformed links as plain text. */ }
  }
  const code = /^```|^(?:bash|curl|sudo|cd|npm|npx|git|python|node|codesign|xattr|defaults|VBoxManage)(?:\s|$)/.test(text);
  const links=code?[]:[...text.matchAll(/https?:\/\/[^\s<>]+/gi)].map(match=>match[0].replace(/[),.!?;]+$/,'')).slice(0,3);
  return <><p className={`message-text ${code ? 'relay-code' : ''}`}>{text}</p>{links.map((value,index)=>{try{return <RichLink key={value+index} url={new URL(value)} open={open}/>;}catch{return null;}})}</>;
}
export function transferHasNewMessages(previous: string, next: string, messages: Message[]) {
  return !!previous && previous !== next && messages.at(-1)?.id === next;
}
