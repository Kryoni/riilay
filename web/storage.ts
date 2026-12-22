// Some WebKit builds cannot persist Blob/File objects in IndexedDB. Store bytes
// instead, and recreate blobs when reading. Older Blob-based records still work.
async function encode(value: unknown): Promise<unknown> {
  if (value instanceof Blob) return { __relayBlobV1: true, type: value.type, bytes: await value.arrayBuffer() };
  if (Array.isArray(value)) return Promise.all(value.map(encode));
  if (value && typeof value==='object' && !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value)) return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key,item])=>[key,await encode(item)])));
  return value;
}
function decode(value: unknown): unknown {
  if (value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
  if (value && typeof value==='object' && '__relayBlobV1' in value && value.__relayBlobV1===true && 'bytes' in value && value.bytes instanceof ArrayBuffer) return new Blob([value.bytes],{type:'type' in value?String(value.type):''});
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,decode(item)]));
  return value;
}
export class BrowserStore {
  private async fileDirectory():Promise<FileSystemDirectoryHandle|null>{
    if(!navigator.storage?.getDirectory)return null;
    try{return await (await navigator.storage.getDirectory()).getDirectoryHandle('riilay-files',{create:true});}catch{return null;}
  }
  async saveFile(key:string,file:Blob):Promise<void>{
    const chunkSize=4*1024**2;
    const estimate=await navigator.storage?.estimate?.().catch(()=>undefined);
    if(estimate?.quota!==undefined&&estimate.usage!==undefined&&file.size>estimate.quota-estimate.usage)throw new Error('This device does not have enough browser storage to queue this file. Free up local storage or use a device with more space.');
    const directory=await this.fileDirectory();let writer:FileSystemWritableFileStream|undefined;let backend:'opfs'|'chunks'='chunks';
    try{
      if(directory){const handle=await directory.getFileHandle(encodeURIComponent(key),{create:true});if(typeof handle.createWritable==='function'){writer=await handle.createWritable();backend='opfs';}else await directory.removeEntry(encodeURIComponent(key));}
      await this.write(key+':file',{size:file.size,type:file.type,chunkSize,backend:writer?'opfs':'chunks',complete:false});
      for(let start=0,index=0;start<file.size;start+=chunkSize,index++){
        const bytes=await file.slice(start,Math.min(start+chunkSize,file.size)).arrayBuffer();
        if(writer)await writer.write(bytes);else await this.write(`${key}:chunk:${index}`,bytes);
      }
      if(writer){await writer.close();writer=undefined;}
      await this.write(key+':file',{size:file.size,type:file.type,chunkSize,backend,complete:true});
    }catch(error){await writer?.abort().catch(()=>{});await this.deleteFile(key).catch(()=>{});throw new Error((error as Error).name==='QuotaExceededError'?'This device ran out of browser storage while saving the file. Free up local storage and try again.':'Could not save this file on the device. Check available storage and try again.');}
  }
  async fileSlice(key:string,start:number,end:number):Promise<Blob>{
    const info=await this.read<{size:number;type:string;chunkSize:number;backend:string;complete:boolean}|null>(key+':file',null);
    if(!info?.complete||start<0||end<start||end>info.size)throw new Error('The saved attachment is unavailable. Attach it again.');
    if(info.backend==='opfs'){
      const directory=await this.fileDirectory();if(!directory)throw new Error('Could not open the saved attachment.');
      const file=await (await directory.getFileHandle(encodeURIComponent(key))).getFile();if(file.size!==info.size)throw new Error('The saved attachment is incomplete. Attach it again.');return file.slice(start,end,info.type);
    }
    const pieces:ArrayBuffer[]=[];
    for(let index=Math.floor(start/info.chunkSize);index*info.chunkSize<end;index++){
      const bytes=await this.read<ArrayBuffer|null>(`${key}:chunk:${index}`,null);
      if(!bytes||bytes.byteLength!==Math.min(info.chunkSize,info.size-index*info.chunkSize))throw new Error('The saved attachment is incomplete. Attach it again.');
      pieces.push(bytes.slice(Math.max(0,start-index*info.chunkSize),Math.min(bytes.byteLength,end-index*info.chunkSize)));
    }
    return new Blob(pieces,{type:info.type});
  }
  async deleteFile(key:string):Promise<void>{
    const directory=await this.fileDirectory();if(directory)await directory.removeEntry(encodeURIComponent(key)).catch(error=>{if(error.name!=='NotFoundError')throw error;});
    const database=await this.database;
    await new Promise<void>((resolve,reject)=>{const tx=database.transaction('records','readwrite');const cursor=tx.objectStore('records').openCursor(IDBKeyRange.bound(key+':',key+':\uffff'));cursor.onsuccess=()=>{const entry=cursor.result;if(entry){entry.delete();entry.continue();}};tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error('Could not remove the local attachment.'));});
  }
  private database: Promise<IDBDatabase>;
  constructor() {
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open('relay-web-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('records');
      request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
      request.onerror = () => reject(new Error('riilay could not open local storage. Allow website storage in Safari.'));
    });
  }
  async read<T>(key: string, fallback: T): Promise<T> {
    const database = await this.database;
    return new Promise((resolve, reject) => {
      const request = database.transaction('records', 'readonly').objectStore('records').get(key);
      request.onsuccess = () => resolve(request.result === undefined ? fallback : decode(request.result) as T);
      request.onerror = () => reject(new Error('Could not read saved transfers.'));
    });
  }
  async batch(values: Record<string, unknown>, remove: string[] = []): Promise<void> {
    const stored = await encode(values) as Record<string, unknown>;
    const database = await this.database;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('records', 'readwrite', { durability: 'strict' });
      const records = transaction.objectStore('records');
      for (const [key, value] of Object.entries(stored)) records.put(value, key);
      for (const key of remove) records.delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(new Error('Could not save on this device. Free up website storage, then try again. Your draft has been kept.'));
    });
  }
  async write(key: string, value: unknown): Promise<void> { await this.batch({ [key]: value }); }
  async clearAccounts(): Promise<void> {
    const database = await this.database;
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('records','readwrite');
      const cursor = transaction.objectStore('records').openCursor();
      cursor.onsuccess = () => { const entry=cursor.result; if (!entry) return; const key=String(entry.key); if (key==='last-account' || key.startsWith('account-')) entry.delete(); entry.continue(); };
      transaction.oncomplete=()=>resolve();
      transaction.onabort=transaction.onerror=()=>reject(new Error('Could not clear saved history on this device.'));
    });
    const directory=await this.fileDirectory();if(directory)for await(const [name] of (directory as FileSystemDirectoryHandle&{entries():AsyncIterable<[string,FileSystemHandle]>}).entries()){if(decodeURIComponent(name).startsWith('account-'))await directory.removeEntry(name);}
  }
}
