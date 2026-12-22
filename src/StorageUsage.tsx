import { Cloud } from 'lucide-react';
import type { AppState } from './types';

export function StorageUsage({ state }: { state: AppState }) {
  const bytes = state.storageBytes;
  const gigabytes = bytes == null ? null : bytes > 0 && bytes < 1_000_000 ? '<0.001' : (bytes / 1_000_000_000).toFixed(3);
  const text = state.mode === 'local' ? 'Local demo · No Drive storage used' : state.mode === 'disconnected' ? 'riilay folder · Connect Google to view usage' : gigabytes == null ? 'riilay folder · Storage usage unavailable' : `riilay folder · ${gigabytes} GB used`;
  return <div className="storage-usage" role="status" aria-label="riilay folder storage" title={bytes == null ? undefined : `${bytes.toLocaleString()} bytes in riilay (1 GB = 1,000,000,000 bytes)`}><Cloud size={13}/><span>{text}</span></div>;
}
