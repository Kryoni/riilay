import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserDrive } from '../web/drive.ts';
import { validateMessage } from '../desktop/contracts.mjs';
const token = () => 'synthetic-token';

test('folder storage limit persists on the existing folder without losing its markers',async()=>{
  let properties={relayRoot:'1',otherSetting:'keep'};
  const drive=new BrowserDrive(token,{fetchImpl:async(url,options)=>{
    assert.ok(url.includes('/files/root_1234567890'));
    if(options.method==='PATCH')properties=JSON.parse(options.body).appProperties;
    return Response.json({id:'root_1234567890',appProperties:properties});
  }});
  drive.rootId='root_1234567890';
  assert.equal(await drive.storageLimit(),null);
  await drive.setStorageLimit(1_000_000_000);
  assert.equal(await drive.storageLimit(),1_000_000_000);
  assert.equal(properties.relayRoot,'1');assert.equal(properties.otherSetting,'keep');
  await drive.setStorageLimit(null);assert.equal(await drive.storageLimit(),null);
  await assert.rejects(drive.setStorageLimit(0),/positive/);
  properties.relayStorageLimitBytes='invalid';await assert.rejects(drive.storageLimit(),/invalid/);
});

for (const oldName of ['Relay transfers','Relay']) test(`web rebrands ${oldName} without creating a folder or moving files`, async () => {
  const writes=[];
  const drive=new BrowserDrive(token,{fetchImpl:async(url,options)=>{
    if(options.method==='PATCH'){writes.push({url,body:JSON.parse(options.body)});return Response.json({id:'root_1234567890'});}
    assert.equal(options.method,undefined);return Response.json({files:[{id:'root_1234567890',name:oldName,appProperties:{relayRoot:'1'}}]});
  }});
  assert.equal(await drive.root(),'root_1234567890');assert.equal(await drive.root(),'root_1234567890');
  assert.equal(writes.length,1);assert.deepEqual(writes[0].body,{name:'riilay'});
});

test('web creates a Relay folder with the shared marker and reserved ID', async () => {
  let metadata;
  const drive=new BrowserDrive(token,{fetchImpl:async(url,options)=>{
    if(url.includes('generateIds'))return Response.json({ids:['root_1234567890']});
    if(options.method==='POST'){metadata=JSON.parse(options.body);return Response.json({id:metadata.id});}
    return Response.json({files:[]});
  }});
  assert.equal(await drive.root(),'root_1234567890');assert.equal(metadata.name,'riilay');assert.deepEqual(metadata.appProperties,{relayRoot:'1'});
});
test('web Drive client paginates and keeps bearer tokens on the Google API host', async () => {
  const requests = [];
  const drive = new BrowserDrive(token, { fetchImpl: async (url, options) => {
    requests.push({ url, options });
    return Response.json(requests.length === 1 ? { files: [{id:'file_1234567890'}], nextPageToken: 'next' } : { files: [{id:'file_9876543210'}] });
  } });
  assert.equal((await drive.list('trashed = false')).length, 2);
  assert.equal(new URL(requests[1].url).searchParams.get('pageToken'), 'next');
  assert.equal(requests[0].options.headers.get('Authorization'), 'Bearer synthetic-token');
  await assert.rejects(drive.request('https://evil.example/collect'), /Unexpected/);
  assert.equal(requests.length, 2);
});
test('web uploads probe an uncertain chunk and resume without sending forbidden Content-Length headers', async () => {
  const ranges = []; let lost = true; const saved = [];
  const drive = new BrowserDrive(token, { wait: async () => {}, fetchImpl: async (url, options) => {
    assert.equal(options.headers.has('Content-Length'), false);
    if (options.method === 'POST') return new Response('', { headers: { location:'https://www.googleapis.com/upload/session' } });
    if (options.method === 'PUT') {
      const range = options.headers.get('Content-Range'); ranges.push(range);
      if (lost) { lost = false; throw new Error('Response lost'); }
      if (range.startsWith('bytes */')) return new Response(null, { status:308, headers:{range:'bytes=0-4194303'} });
      return Response.json({id:'file_1234567890'});
    }
    return Response.json({error:{}}, {status:404});
  } });
  const file = { id:'stage_1234567890',driveId:'file_1234567890', name:'large.bin',size:6*1024**2,mimeType:'application/octet-stream',blob:new Blob([new Uint8Array(6*1024**2)]) };
  await drive.upload(file,'root_1234567890','message_1234567890',value => saved.push(value),async () => {});
  assert.deepEqual(ranges,['bytes 0-4194303/6291456','bytes */6291456','bytes 4194304-6291455/6291456']);
  assert.deepEqual(saved,[4194304,6291456]);
});
test('web retry reuses its saved resumable URL and skips acknowledged bytes', async () => {
  const ranges = [];
  const drive = new BrowserDrive(token, { fetchImpl: async (_url, options) => {
    if(options.method === 'PUT') {
      const range=options.headers.get('Content-Range');ranges.push(range);
      return range.startsWith('bytes */') ? new Response(null,{status:308,headers:{range:'bytes=0-4194303'}}) : Response.json({id:'file_1234567890'});
    }
    assert.notEqual(options.method,'POST');return Response.json({error:{}},{status:404});
  } });
  await drive.upload({id:'stage_1234567890',driveId:'file_1234567890',sessionUrl:'https://www.googleapis.com/upload/saved-session',name:'large.bin',size:6*1024**2,mimeType:'application/octet-stream',blob:new Blob([new Uint8Array(6*1024**2)])},'root_1234567890','message_1234567890',()=>{},async()=>{});
  assert.deepEqual(ranges,['bytes */6291456','bytes 4194304-6291455/6291456']);
});
test('web manifest is compatible with the Windows validator and retries safely after a committed-ID conflict', async () => {
  const message={version:1,id:crypto.randomUUID(),createdAt:new Date().toISOString(),text:'From my phone',target:'windows',sender:{deviceId:crypto.randomUUID(),name:'My iPhone',platform:'iphone'},attachments:[]};
  let sent;
  const drive=new BrowserDrive(token,{fetchImpl:async(_url,options)=>{
    if(options.method==='POST'){sent=await options.body.text();return Response.json({error:{}},{status:409});}
    return sent ? Response.json({id:'manifest_1234567890',appProperties:{relayRole:'message'}}) : Response.json({error:{}},{status:404});
  }});
  await drive.commit(message,'manifest_1234567890','root_1234567890');
  assert.ok(sent.includes(JSON.stringify(message)));
  assert.deepEqual(validateMessage(message),message);
});
test('web rejects oversized remote downloads and skips invalid transfer schemas', async () => {
  let requests=0;
  const drive=new BrowserDrive(token,{fetchImpl:async url=>{
    requests++;
    if(url.includes('/files?'))return Response.json({files:[{id:'invalid_1234567890'},{id:'valid_1234567890'}]});
    if(url.includes('invalid_'))return Response.json({version:500,text:'malformed'});
    if(url.includes('valid_'))return Response.json({version:1,id:'message_1234567890',text:'Safe text',createdAt:new Date().toISOString(),target:'all',sender:{deviceId:'windows',name:'Laptop',platform:'windows'},attachments:[]});
    return new Response('123456',{headers:{'content-length':'99999'}});
  }});
  await assert.rejects(drive.blob('large_1234567890','text/plain',10),/too large/);
  const result=await drive.messages();assert.equal(result.skipped,1);assert.equal(result.records[0].text,'Safe text');assert.equal(requests,4);
});
test('web treats expired authorization as an actionable reconnect, with no background popup or retry', async () => {
  let calls=0;
  const drive=new BrowserDrive(token,{fetchImpl:async()=>{calls++;return Response.json({error:{}},{status:401});}});
  await assert.rejects(drive.list('trashed = false'),/Reconnect Google/);assert.equal(calls,1);
});

test('folder usage totals every page, caches repeated polls, and can refresh after upload', async () => {
  let calls=0;let changed=false;
  const drive=new BrowserDrive(token,{fetchImpl:async url=>{
    calls++;const search=new URL(url).searchParams;assert.equal(search.get('q'),"trashed = false and 'root_1234567890' in parents");
    if(search.has('pageToken'))return Response.json({files:[{id:'metadata',size:'75'},{id:'subfolder',mimeType:'application/vnd.google-apps.folder'}]});
    return Response.json({files:[{id:'photo',size:changed?'2000000000':'1000000000'}],nextPageToken:'second'});
  }});
  drive.rootId='root_1234567890';
  assert.equal(await drive.folderUsage(),1000000075);assert.equal(await drive.folderUsage(),1000000075);assert.equal(calls,2);
  changed=true;assert.equal(await drive.folderUsage(true),2000000075);assert.equal(calls,4);
});
