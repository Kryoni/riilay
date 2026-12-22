import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import { DriveClient } from '../desktop/drive.mjs';
const auth={accessToken:async()=> 'test-token'};

for (const oldName of ['Relay transfers','Relay']) test(`Windows rebrands ${oldName} in place without changing its ID or contents`,async()=>{
  const writes=[];
  const drive=new DriveClient(auth,{fetchImpl:async(url,options)=>{
    if(options.method==='PATCH'){writes.push({url,body:JSON.parse(options.body)});return Response.json({id:'root_123456789'});}
    assert.equal(options.method,undefined);return Response.json({files:[{id:'root_123456789',name:oldName,appProperties:{relayRoot:'1'}}]});
  }});
  assert.equal(await drive.root(),'root_123456789');assert.equal(await drive.root(),'root_123456789');
  assert.equal(writes.length,1);assert.deepEqual(writes[0].body,{name:'riilay'});assert.ok(writes[0].url.includes('/files/root_123456789'));
});

test('Windows creates new transfer folders named Relay',async()=>{
  let metadata;
  const drive=new DriveClient(auth,{fetchImpl:async(_url,options)=>{
    if(options.method==='POST'){metadata=JSON.parse(options.body);return Response.json({id:'root_123456789'});}
    return Response.json({files:[]});
  }});
  await drive.root();assert.equal(metadata.name,'riilay');assert.deepEqual(metadata.appProperties,{relayRoot:'1'});
});
test('Drive listing follows all pages rather than dropping old messages',async()=>{
  const urls=[];const drive=new DriveClient(auth,{fetchImpl:async url=>{urls.push(url);return urls.length===1?Response.json({files:[{id:'one'}],nextPageToken:'page2'}):Response.json({files:[{id:'two'}]});}});
  assert.equal((await drive.list("trashed = false")).length,2);assert.equal(new URL(urls[1]).searchParams.get('pageToken'),'page2');
});
test('retryable errors back off; authorization never goes to an untrusted upload host',async()=>{
  let calls=0;const waits=[];const drive=new DriveClient(auth,{fetchImpl:async()=> ++calls<3?new Response('',{status:503}):Response.json({ok:true}),wait:async ms=>{waits.push(ms);}});
  assert.deepEqual(await drive.json('https://www.googleapis.com/drive/v3/files'),{ok:true});assert.deepEqual(waits,[500,1000]);await assert.rejects(drive.request('https://evil.example/upload'),/Unexpected/);assert.equal(calls,3);
});
test('multipart retry treats an already committed reserved ID as success',async()=>{
  const drive=new DriveClient(auth,{fetchImpl:async (url,options)=>options.method==='POST'?Response.json({error:{}},{status:409}):Response.json({id:'manifest_123456789'})});
  assert.equal((await drive.multipart({id:'manifest_123456789'},Buffer.from('{}'),'application/json')).id,'manifest_123456789');
});
test('an uncertain large-file PUT queries the upload session and resumes at the server offset',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'relay-upload-'));try{
    const source=path.join(directory,'large');const bytes=Buffer.alloc(9*1024**2,42);await writeFile(source,bytes);const ranges=[];let first=true;
    const drive=new DriveClient(auth,{wait:async()=>{},fetchImpl:async(url,options)=>{
      if(options.method==='POST')return new Response('',{status:200,headers:{location:'https://www.googleapis.com/upload/session'}});
      if(options.method==='PUT'){const range=options.headers['Content-Range'];ranges.push(range);if(first){first=false;throw new Error('response lost');}if(range.startsWith('bytes */'))return new Response(null,{status:308,headers:{range:'bytes=0-8388607'}});return Response.json({id:'large_123456789'});}
      return Response.json({error:{}},{status:404});
    }});
    const progress=[];await drive.upload({path:source,driveId:'large_123456789',name:'large.bin',size:bytes.length,mimeType:'application/octet-stream'},'root_123456789','message_123456789',value=>progress.push(value));
    assert.deepEqual(ranges,['bytes 0-8388607/9437184','bytes */9437184','bytes 8388608-9437183/9437184']);assert.deepEqual(progress,[8388608,9437184]);
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('folder usage totals every page, caches repeated polls, and can refresh after upload', async () => {
  let calls=0;let changed=false;
  const drive=new DriveClient(auth,{fetchImpl:async url=>{
    calls++;const search=new URL(url).searchParams;assert.equal(search.get('q'),"trashed = false and 'root_1234567890' in parents");
    if(search.has('pageToken'))return Response.json({files:[{id:'metadata',size:'75'},{id:'subfolder',mimeType:'application/vnd.google-apps.folder'}]});
    return Response.json({files:[{id:'photo',size:changed?'2000000000':'1000000000'}],nextPageToken:'second'});
  }});
  drive.rootId='root_1234567890';
  assert.equal(await drive.folderUsage(),1000000075);assert.equal(await drive.folderUsage(),1000000075);assert.equal(calls,2);
  changed=true;assert.equal(await drive.folderUsage(true),2000000075);assert.equal(calls,4);
});
