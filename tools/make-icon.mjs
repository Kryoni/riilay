import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
const n=256; const pixels=Buffer.alloc((n*4+1)*n);
const segmentDistance=(x,y,ax,ay,bx,by)=>{const t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2)));return Math.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay));};
const lines=[[67,95,185,95],[185,95,152,62],[71,163,189,163],[71,163,104,196]];
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const off=y*(n*4+1)+1+x*4;
  const dx=Math.max(0,Math.abs(x-127.5)-76),dy=Math.max(0,Math.abs(y-127.5)-76);
  const alpha=Math.max(0,Math.min(1,50-Math.hypot(dx,dy)));
  const white=Math.max(0,Math.min(1,10-Math.min(...lines.map(args=>segmentDistance(x,y,...args)))));
  pixels[off]=Math.round(193*(1-white)+255*white);pixels[off+1]=Math.round(95*(1-white)+255*white);pixels[off+2]=Math.round(60*(1-white)+255*white);pixels[off+3]=Math.round(alpha*255);
}
function crc(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function chunk(type,bytes){const name=Buffer.from(type);const len=Buffer.alloc(4);len.writeUInt32BE(bytes.length);const checksum=Buffer.alloc(4);checksum.writeUInt32BE(crc(Buffer.concat([name,bytes])));return Buffer.concat([len,name,bytes,checksum]);}
const header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=6;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
const ico=Buffer.alloc(22);ico.writeUInt16LE(1,2);ico.writeUInt16LE(1,4);ico.writeUInt16LE(1,10);ico.writeUInt16LE(32,12);ico.writeUInt32LE(png.length,14);ico.writeUInt32LE(22,18);
await mkdir('assets',{recursive:true});await writeFile('assets/relay.png',png);await writeFile('assets/relay.ico',Buffer.concat([ico,png]));
