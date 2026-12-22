// This module and the decoder are loaded only for HEIC/HEIF photos. Conversion
// stays on the device; the original uploaded bytes are never replaced.
let conversionTail:Promise<unknown>=Promise.resolve();
async function convert(blob:Blob):Promise<Blob>{
  let bitmap:ImageBitmap;
  try{bitmap=await createImageBitmap(blob);}
  catch{const {heicTo}=await import('heic-to/csp');bitmap=await heicTo({blob,type:'bitmap'});}
  let canvas:HTMLCanvasElement|undefined;
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>64000000)throw new Error('This HEIC photo is too large to preview safely. Download the original to view it.');
    canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext('2d');if(!context)throw new Error('Image conversion is unavailable in this browser.');
    context.drawImage(bitmap,0,0);
    return await new Promise<Blob>((resolve,reject)=>canvas!.toBlob(value=>value?resolve(value):reject(new Error('Could not create the image preview.')),'image/png'));
  }finally{bitmap.close();if(canvas){canvas.width=1;canvas.height=1;}}
}
export async function heicToPng(blob:Blob):Promise<Blob>{
  // Serialize decoding so several visible iPhone photos don't exhaust memory.
  const job=conversionTail.then(()=>convert(blob));conversionTail=job.catch(()=>{});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([job,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('HEIC conversion took too long. Download the original or reload to retry.')),45000);})]);}
  catch(reason){if(reason instanceof Error)throw reason;throw new Error('This HEIC photo could not be decoded. Download the original to view it.');}
  finally{clearTimeout(timer);}
}
