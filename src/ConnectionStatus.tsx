import {CloudCheck,CloudOff} from 'lucide-react';

export function ConnectionStatus({bytes,connected,status}:{bytes:number|null;connected:boolean;status:string}) {
  const usage=bytes==null?'—':bytes>0&&bytes<1_000_000?'<0.001':(bytes/1_000_000_000).toFixed(3);
  return <span className="settings-connection-status" data-connected={connected}>
    <span className="connection-symbol" aria-label={status} title={status}>{connected?<CloudCheck size={15}/>:<CloudOff size={15}/>}</span>
    <span role="status" aria-label="riilay folder storage" title={bytes==null?undefined:`${bytes.toLocaleString()} bytes in riilay (1 GB = 1,000,000,000 bytes)`}>{usage} GB</span>
  </span>;
}
