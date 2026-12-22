export const PROTOCOL = 1;
export const ROOT_NAME = 'riilay';
export const MAX_TEXT = 32000;
export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 5 * 1024 ** 4;
export const isDriveId = value => typeof value === 'string' && /^[\w-]{10,200}$/.test(value);
export function safeName(name) {
  return String(name || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0,180) || 'file';
}
export function validateDraft(draft) {
  if (!draft || typeof draft.text !== 'string' || draft.text.length > MAX_TEXT) throw new Error('Messages can contain up to 32,000 characters.');
  if (!['all','iphone','windows'].includes(draft.target)) throw new Error('Choose a valid destination.');
  if (!Array.isArray(draft.stagedIds) || draft.stagedIds.length > MAX_FILES || draft.stagedIds.some(id => typeof id !== 'string')) throw new Error('Attach up to 20 files at a time.');
  if (!draft.text.trim() && !draft.stagedIds.length) throw new Error('Add a message or a file first.');
  return { text: draft.text, target: draft.target, stagedIds: [...new Set(draft.stagedIds)] };
}
export function validateMessage(value) {
  if (!value || value.version !== PROTOCOL || typeof value.id !== 'string' || !/^[\w-]{10,100}$/.test(value.id)) throw new Error('Invalid transfer record.');
  if (typeof value.text !== 'string' || value.text.length > MAX_TEXT || !['all','iphone','windows'].includes(value.target)) throw new Error('Invalid transfer content.');
  if (!Number.isFinite(Date.parse(value.createdAt)) || !value.sender || typeof value.sender.deviceId !== 'string' || typeof value.sender.name !== 'string' || value.sender.name.length > 120 || !['windows','iphone'].includes(value.sender.platform)) throw new Error('Invalid transfer sender.');
  if (!Array.isArray(value.attachments) || value.attachments.length > MAX_FILES) throw new Error('Invalid transfer attachments.');
  const attachments = value.attachments.map(file => {
    if (!isDriveId(file.id) || typeof file.name !== 'string' || file.name.length > 240 || !Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_FILE_BYTES || typeof file.mimeType !== 'string' || file.mimeType.length > 120) throw new Error('Invalid file in transfer.');
    return { id: file.id, name: safeName(file.name), size: file.size, mimeType: file.mimeType };
  });
  return { version: PROTOCOL, id: value.id, text: value.text, target: value.target, createdAt: value.createdAt, sender: { deviceId: value.sender.deviceId.slice(0,100), name: value.sender.name, platform: value.sender.platform, ...(value.sender.platform === 'windows' && value.sender.os === 'macos' ? { os: 'macos' } : {}) }, attachments };
}
export function mergeMessages(remote, pending) {
  const records = new Map(remote.map(message => [message.id, { ...message, status: 'sent' }]));
  for (const item of pending) if (!records.has(item.message.id)) records.set(item.message.id, { ...item.message, status: item.status, error: item.error, progress: item.progress ?? 0 });
  return [...records.values()].sort((a,b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}
