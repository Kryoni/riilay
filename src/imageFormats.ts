interface ImageFile {name:string;mimeType:string}
export function isHeicImage(file:ImageFile):boolean{
  return /\.(heic|heif)$/i.test(file.name.trim())||/^image\/(?:x-)?hei[cf](?:-sequence)?$/i.test(file.mimeType.split(';')[0].trim());
}
export function isImageAttachment(file:ImageFile):boolean{
  return file.mimeType.startsWith('image/')||isHeicImage(file);
}
