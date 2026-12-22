import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Check, Copy, LoaderCircle, Share2 } from 'lucide-react';
import type { Attachment } from './types';
import { browserBridge } from './browser';
const api=window.relay??browserBridge;

export function DesktopToolbar({ text, file, download, share, notify }: { text?: string; file?: Attachment; download: (id: string) => Promise<void>; share: (text?: string, file?: Attachment) => Promise<void>; notify: (text: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      if (file) await api.copyImage(file.id); else await api.copyText(text || '');
      setCopied(true); notify(file ? 'Image copied' : 'Copied'); clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1200);
    } catch (error) { notify((error as Error).message); }
  };
  return <div className="card-tools" role="group" aria-label={file ? `Actions for ${file.name}` : 'Message actions'}>
    {(!file || file.mimeType.startsWith('image/')) && <button className="tool" aria-label={file ? `Copy image ${file.name}` : 'Copy message'} title={file ? 'Copy image' : 'Copy'} onClick={() => void copy()}>{copied ? <Check size={16}/> : <Copy size={16}/>}</button>}
    {file && <button className="tool" aria-label={`Download ${file.name}`} title="Download" onClick={() => void download(file.id)}><ArrowDownToLine size={16}/></button>}
    <button className="tool" aria-label={file ? `Share ${file.name}` : 'Share message'} title={sharing ? 'Preparing file…' : 'Share'} disabled={sharing} onClick={() => { setSharing(true); void share(text, file).finally(() => setSharing(false)); }}>{sharing ? <LoaderCircle size={16}/> : <Share2 size={16}/>}</button>
  </div>;
}
