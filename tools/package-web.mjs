import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import path from 'node:path';
await access('web-dist/index.html');
// Zip only the built public app, never the workspace or OAuth configuration files.
const source=path.resolve('web-dist'),destination=path.resolve('release/Relay-Web.zip');
function crc(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
async function entries(folder,prefix='') {
  const files=[];
  for(const item of await readdir(folder,{withFileTypes:true})) {
    const relative=prefix+item.name;
    if(item.isDirectory())files.push(...await entries(path.join(folder,item.name),relative+'/'));
    else if(item.isFile())files.push({name:relative,bytes:await readFile(path.join(folder,item.name))});
  }
  return files;
}
const chunks=[],central=[];let offset=0;
const files=await entries(source);
for(const file of files) {
  const name=Buffer.from(file.name),bytes=deflateRawSync(file.bytes),checksum=crc(file.bytes);
  const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800,6);header.writeUInt16LE(8,8);header.writeUInt16LE(0x21,12);header.writeUInt32LE(checksum,14);header.writeUInt32LE(bytes.length,18);header.writeUInt32LE(file.bytes.length,22);header.writeUInt16LE(name.length,26);
  const record=Buffer.alloc(46);record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,4);record.writeUInt16LE(20,6);record.writeUInt16LE(0x800,8);record.writeUInt16LE(8,10);record.writeUInt16LE(0x21,14);record.writeUInt32LE(checksum,16);record.writeUInt32LE(bytes.length,20);record.writeUInt32LE(file.bytes.length,24);record.writeUInt16LE(name.length,28);record.writeUInt32LE(offset,42);
  chunks.push(header,name,bytes);central.push(record,name);offset+=header.length+name.length+bytes.length;
}
const index=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16);
await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,Buffer.concat([...chunks,index,end]));
console.log(destination);
