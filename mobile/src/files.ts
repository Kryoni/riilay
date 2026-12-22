import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import { MAX_PREVIEW_FILE, safeName, type LocalAttachment } from './model';

const directory = () => new Directory(Paths.document, 'relay-preview');
// Store relative filenames so iOS container paths can change without losing attachments.
export const attachmentUri = (file: LocalAttachment) => new File(directory(), file.storedName).uri;
export async function keepAttachment(input: { uri: string; name: string; size?: number; mimeType?: string; width?: number; height?: number }): Promise<LocalAttachment> {
  if (Platform.OS === 'web') throw new Error('Use Expo Go on your phone to test the native file picker.');
  const source = new File(input.uri);
  const size = input.size ?? source.size;
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_PREVIEW_FILE) throw new Error('The native preview supports files up to 100 MB.');
  const folder = directory();
  folder.create({ intermediates: true, idempotent: true });
  const id = randomUUID();
  const extension = input.name.split('.').pop();
  const storedName = `${id}.${extension && /^[a-zA-Z0-9]{1,12}$/.test(extension) ? extension : 'bin'}`;
  const destination = new File(folder, storedName);
  try {
    await source.copy(destination);
    return { id, storedName, name: safeName(input.name), size, mimeType: input.mimeType || 'application/octet-stream', width: input.width, height: input.height };
  } catch (error) {
    if (destination.exists) destination.delete();
    throw error;
  }
}
export function removeAttachment(file: LocalAttachment) {
  const item = new File(directory(), file.storedName);
  if (item.exists) item.delete();
}
