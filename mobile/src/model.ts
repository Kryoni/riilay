export const MAX_TEXT = 32000;
export const MAX_FILES = 20;
export const MAX_PREVIEW_FILE = 100 * 1024 ** 2;

export interface LocalAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  storedName: string;
  width?: number;
  height?: number;
}
export interface LocalMessage {
  version: 1;
  id: string;
  text: string;
  createdAt: string;
  sender: { deviceId: string; name: string; platform: 'iphone' };
  target: 'all';
  attachments: LocalAttachment[];
}
export interface PreviewState {
  version: 1;
  messages: LocalMessage[];
  draft: string;
  staged: LocalAttachment[];
}
export const emptyState = (): PreviewState => ({ version: 1, messages: [], draft: '', staged: [] });
export const safeName = (name: string) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 160) || 'file';
export function validateAttachment(file: LocalAttachment): boolean {
  return !!file && typeof file.id === 'string' && typeof file.name === 'string' && file.name.length <= 240
    && typeof file.storedName === 'string' && /^[a-zA-Z0-9_-]{10,100}\.[a-zA-Z0-9]{1,12}$/.test(file.storedName)
    && Number.isSafeInteger(file.size) && file.size >= 0 && file.size <= MAX_PREVIEW_FILE
    && typeof file.mimeType === 'string' && file.mimeType.length <= 120;
}
export function restoreState(raw: string | null): PreviewState {
  if (!raw) return emptyState();
  const value = JSON.parse(raw) as PreviewState;
  if (value.version !== 1 || !Array.isArray(value.messages) || typeof value.draft !== 'string'
    || value.draft.length > MAX_TEXT || !Array.isArray(value.staged) || value.staged.length > MAX_FILES
    || !value.staged.every(validateAttachment)) throw new Error('The saved preview could not be read. It has not been overwritten.');
  for (const item of value.messages) {
    if (!item || item.version !== 1 || typeof item.id !== 'string' || typeof item.text !== 'string'
      || item.text.length > MAX_TEXT || !Number.isFinite(Date.parse(item.createdAt))
      || item.target !== 'all' || item.sender?.platform !== 'iphone' || typeof item.sender.name !== 'string'
      || !Array.isArray(item.attachments) || item.attachments.length > MAX_FILES
      || !item.attachments.every(validateAttachment)) throw new Error('The saved preview could not be read. It has not been overwritten.');
  }
  return value;
}
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
export function matches(message: LocalMessage, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return !needle || `${message.text} ${message.attachments.map(file => file.name).join(' ')}`.toLocaleLowerCase().includes(needle);
}
