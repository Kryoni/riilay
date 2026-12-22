import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
// Rasterize Relay's existing arrow mark at PWA sizes, with an opaque mask-safe background.
const lines = [[19,25,45,25],[45,25,39,19],[45,25,39,31],[45,40,19,40],[19,40,25,34],[19,40,25,46]];
const distance = (x,y,ax,ay,bx,by) => { const t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2))); return Math.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay)); };
function crc(bytes) { let c=0xffffffff; for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0; }
function chunk(type,bytes){const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(bytes.length);checksum.writeUInt32BE(crc(Buffer.concat([name,bytes])));return Buffer.concat([length,name,bytes,checksum]);}
function png(n) {
  const pixels=Buffer.alloc((n*4+1)*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
    const px=(x+.5)/n*64,py=(y+.5)/n*64;
    const a=Math.max(0,Math.min(1,(1.65-Math.min(...lines.map(line=>distance(px,py,...line))))*n/64));
    const off=y*(n*4+1)+1+x*4;
    [193,95,60].forEach((color,i)=>pixels[off+i]=Math.round(color*(1-a)+255*a)); pixels[off+3]=255;
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
await mkdir('web/public/icons',{recursive:true});
for(const [name,n] of [['apple-touch-icon',180],['icon-192',192],['icon-512',512],['maskable-512',512]]) await writeFile(`web/public/icons/${name}.png`,png(n));
console.log('Generated four Relay Home Screen icons.');
