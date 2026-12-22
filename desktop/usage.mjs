export function folderBytes(files) {
  let total = 0;
  for (const file of files) {
    if (file.mimeType === 'application/vnd.google-apps.folder' || file.size == null) continue;
    const value = Number(file.size);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Drive returned an invalid file size.');
    total += value;
    if (!Number.isSafeInteger(total)) throw new Error('Drive folder size is too large to display accurately.');
  }
  return total;
}
