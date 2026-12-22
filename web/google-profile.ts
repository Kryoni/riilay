export function googleProfilePicture(value: unknown): string | undefined {
  if(typeof value!=='string')return undefined;
  try {const url=new URL(value);return url.protocol==='https:' && /(^|\.)googleusercontent\.com$/.test(url.hostname) && !url.username && !url.password ? url.href : undefined;}catch{return undefined;}
}
