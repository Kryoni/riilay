import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,readFile,rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RelayService } from '../desktop/service.mjs';
import { validateDraft,validateMessage,mergeMessages } from '../desktop/contracts.mjs';
const message=(id='message_1234567890')=>({version:1,id,text:'hello',createdAt:new Date().toISOString(),target:'iphone',sender:{deviceId:'windows_12345',name:'My laptop',platform:'windows'},attachments:[]});
class MemoryStore{values=new Map();async read(key,fallback){return structuredClone(this.values.has(key)?this.values.get(key):fallback);}async write(key,value){this.values.set(key,structuredClone(value));}}
async function fixture(){const directory=await mkdtemp(path.join(os.tmpdir(),'relay-test-'));const store=new MemoryStore();const service=new RelayService({directory,store,openBrowser:async()=>{}});await service.initialize();return {service,store,directory,cleanup:()=>rm(directory,{recursive:true,force:true})};}
test('empty drafts and oversized text cannot be sent',()=>{assert.throws(()=>validateDraft({text:' ',target:'iphone',stagedIds:[]}),/first/);assert.throws(()=>validateDraft({text:'a'.repeat(32001),target:'iphone',stagedIds:[]}),/32,000/);assert.throws(()=>validateDraft({text:'hello',target:'other',stagedIds:[]}),/destination/);});
test('cloud records cannot contain unsafe filenames, invalid IDs, or unsupported schemas',()=>{
  const value=message();value.attachments=[{id:'drive_id_1234567',name:'../../file.txt',size:10,mimeType:'text/plain'}];assert.equal(validateMessage(value).attachments[0].name,'.._.._file.txt');value.version=2;assert.throws(()=>validateMessage(value),/Invalid/);value.version=1;value.attachments[0].id='../token';assert.throws(()=>validateMessage(value),/Invalid/);
});
test('a committed cloud message wins over an interrupted local send',()=>{const record=message();const merged=mergeMessages([record],[{message:record,status:'failed'}]);assert.equal(merged.length,1);assert.equal(merged[0].status,'sent');});
test('Mac sends retain the legacy desktop schema so existing clients accept the records',async()=>{
  const f=await fixture();try{
    const mac=new RelayService({directory:f.directory,store:new MemoryStore(),openBrowser:async()=>{},platform:'darwin'});
    await mac.initialize();await mac.localMode();await mac.send({text:'From my Mac',target:'all',stagedIds:[]});
    const record=mac.snapshot().messages[0];
    assert.equal(mac.snapshot().device.name,'My Mac');assert.equal(mac.snapshot().device.os,'macos');
    assert.equal(record.sender.platform,'windows');assert.equal(record.sender.os,'macos');
    assert.equal(validateMessage(record).sender.os,'macos');
    const legacy=structuredClone(record);delete legacy.sender.os;
    assert.equal(validateMessage(legacy).text,'From my Mac');
    const unrelated=message();unrelated.sender.os='untrusted';assert.equal(validateMessage(unrelated).sender.os,undefined);
  }finally{await f.cleanup();}
});
test('local sandbox stages files, sends real text, and preserves attachments after restart',async()=>{
  const f=await fixture();try{await f.service.localMode();const source=path.join(f.directory,'note.txt');await writeFile(source,'a real attachment');const staged=await f.service.stagePath(source);await f.service.send({text:'hello phone',target:'iphone',stagedIds:[staged.id]});assert.equal(f.service.snapshot().messages[0].status,'local');assert.equal(f.service.snapshot().messages[0].target,'all');const id=f.service.snapshot().messages[0].attachments[0].id;assert.equal((await f.service.fileBytes(id,1000)).toString(),'a real attachment');const next=new RelayService({directory:f.directory,store:f.store,openBrowser:async()=>{}});await next.initialize();await next.localMode();assert.equal(next.snapshot().messages[0].text,'hello phone');assert.equal((await next.fileBytes(id,1000)).toString(),'a real attachment');}finally{await f.cleanup();}
});
test('clipboard files keep their original names and bytes after sending and reopening',async()=>{
  const f=await fixture();try{
    await f.service.localMode();const bytes=Buffer.from('Pasted file bytes');
    const staged=await f.service.stageBytes({name:'pasted-note.txt',bytes});
    assert.equal(staged.name,'pasted-note.txt');
    await f.service.send({text:'',target:'all',stagedIds:[staged.id]});
    const next=new RelayService({directory:f.directory,store:f.store,openBrowser:async()=>{}});await next.initialize();await next.localMode();
    const file=next.snapshot().messages[0].attachments[0];assert.equal(file.name,'pasted-note.txt');assert.deepEqual(await next.fileBytes(file.id,1000),bytes);
  }finally{await f.cleanup();}
});
test('a failed cloud send persists and reuses reserved IDs on retry, committing only after uploads',async()=>{
  const f=await fixture();try{
    f.service.mode='google';f.service.session.profile={id:'account1'};const source=path.join(f.directory,'photo.txt');await writeFile(source,'file bytes');const staged=await f.service.stagePath(source);let fail=true,generated=0;const events=[];
    f.service.drive={root:async()=> 'root_123456789',ids:async()=>{generated++;return ['file_123456789','manifest_123456'];},upload:async(file,root,id,progress)=>{events.push('upload');assert.equal(file.driveId,'file_123456789');if(fail)throw new Error('Offline');progress(file.size);},folderUsage:async()=>{throw new Error('Statistics unavailable');},commit:async(msg,id)=>{events.push('commit');assert.equal(msg.target,'all');assert.equal(id,'manifest_123456');assert.equal(msg.attachments[0].id,'file_123456789');}};
    await f.service.send({text:'text and file',target:'iphone',stagedIds:[staged.id]});await f.service.uploadTask;const pending=f.service.snapshot().messages[0];assert.equal(pending.status,'failed');assert.deepEqual(events,['upload']);assert.equal(f.store.values.get('account-account1').outbox.length,1);
    fail=false;await f.service.retry(pending.id);await f.service.uploadTask;assert.equal(generated,1);assert.deepEqual(events,['upload','upload','commit']);assert.equal(f.service.snapshot().messages[0].status,'sent');assert.equal(f.store.values.get('account-account1').outbox.length,0);assert.equal(await readFile(source,'utf8'),'file bytes');
  }finally{await f.cleanup();}
});
test('accounts keep separate message caches and outboxes',async()=>{const f=await fixture();try{f.service.mode='google';f.service.session.profile={id:'first'};f.service.remote=[message()];await f.service.persist();f.service.session.profile={id:'second'};await f.service.loadAccount();assert.equal(f.service.remote.length,0);f.service.session.profile={id:'first'};await f.service.loadAccount();assert.equal(f.service.remote.length,1);}finally{await f.cleanup();}});
test('sync cannot race an active upload and replace the local history',async()=>{const f=await fixture();try{f.service.mode='google';f.service.busy=true;f.service.drive={messages:()=>{throw new Error('should not run');}};await f.service.sync();f.service.busy=false;f.service.syncing=true;f.service.session.profile={id:'synthetic'};assert.equal((await f.service.send({text:'x',target:'all',stagedIds:[]})).accepted,true);assert.equal(f.service.outbox.length,1);}finally{await f.cleanup();}});

test('new durable sends queue while an earlier Drive commit is held',async()=>{
 const f=await fixture();let release;try{
  f.service.mode='google';f.service.session.profile={id:'queued-account'};let nextId=0,commits=0;
  f.service.drive={root:async()=> 'root_1234567890',ids:async(count)=>Array.from({length:count},()=>`reserved_${String(++nextId).padStart(10,'0')}`),upload:async(file,_root,_transfer,progress)=>progress(file.size),commit:async()=>{if(++commits===1)await new Promise(resolve=>{release=resolve;});},folderUsage:async()=>0};
  assert.equal((await f.service.send({text:'First',target:'all',stagedIds:[]})).accepted,true);
  for(let tries=0;!release&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(release);
  assert.equal((await f.service.send({text:'Second',target:'all',stagedIds:[]})).accepted,true);
  const attachment=await f.service.stageBytes({name:'queued-photo.png',bytes:new Uint8Array([1,2,3])});
  assert.equal((await f.service.send({text:'Third with photo',target:'all',stagedIds:[attachment.id]})).accepted,true);
  assert.equal(f.service.snapshot().messages.length,3);assert.equal(f.store.values.get('account-queued-account').outbox.length,3);assert.equal(commits,1);
  release();await f.service.uploadTask;assert.equal(f.service.outbox.length,0);assert.equal(f.service.remote.length,3);assert.equal(commits,3);assert.equal(f.store.values.get('account-queued-account').remote.length,3);
 }finally{release?.();await f.service.uploadTask;await f.cleanup();}
});

test('Windows clipboard staging writes bounded chunks and rejects incomplete files',async()=>{const f=await fixture();try{const id=await f.service.beginStage({name:'chunks.bin',size:6,mimeType:'application/octet-stream'});await f.service.stageChunk({id,offset:0,bytes:new Uint8Array([1,2,3])});await assert.rejects(f.service.finishStage(id),/incomplete/);await f.service.stageChunk({id,offset:3,bytes:new Uint8Array([4,5,6])});const file=await f.service.finishStage(id);assert.equal(file.size,6);assert.deepEqual([...await readFile(f.service.staged.get(id).path)],[1,2,3,4,5,6]);await assert.rejects(f.service.beginStage({name:'too-big.bin',size:5497558138881}),/5 TB/);const large=await f.service.beginStage({name:'max.bin',size:5497558138880});await f.service.cancelStage(large);}finally{await f.cleanup();}});
