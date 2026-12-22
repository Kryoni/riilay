import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteTransfer} from '../desktop/delete-transfer.mjs';
function fixture(mode='trash'){
 const message={version:1,id:'message_1234567890',text:'Keep this text',createdAt:new Date().toISOString(),target:'all',sender:{deviceId:'test',name:'Test',platform:'windows'},attachments:[{id:'photo_1234567890',name:'photo.png',size:100,mimeType:'image/png'},{id:'other_1234567890',name:'other.txt',size:10,mimeType:'text/plain'}]};
 const files=[{id:'manifest_1234567890',mimeType:'application/json',appProperties:{relayRole:'message',relayVersion:'1'}},...message.attachments.map(file=>({...file,appProperties:{relayRole:'attachment',relayVersion:'1',relayTransfer:message.id}}))];const writes=[];
 const drive={root:async()=> 'root_1234567890',metadata:async()=>({appProperties:{relayRoot:'1',relayCleanupDeletionMode:mode}}),list:async()=>files,cleanupMessage:async()=>structuredClone(message),invalidateUsage:()=>{},json:async(url,options)=>writes.push({id:new URL(url).pathname.split('/').pop(),body:JSON.parse(options.body)}),request:async(url,options)=>writes.push({id:new URL(url).pathname.split('/').pop(),method:options.method}),replaceCleanupMessage:async(id,value)=>writes.push({id,message:value})};return{drive,message,files,writes};
}
test('deleting one photo trashes only that file and keeps text and other attachments',async()=>{const f=fixture();const result=await deleteTransfer(f.drive,{messageId:f.message.id,fileId:'photo_1234567890',expectedMode:'trash'});assert.equal(f.writes[0].id,'photo_1234567890');assert.deepEqual(f.writes[0].body,{trashed:true});assert.equal(result.message.text,'Keep this text');assert.deepEqual(result.message.attachments.map(file=>file.id),['other_1234567890']);assert.equal(f.writes[1].id,'manifest_1234567890');});
test('whole-message permanent delete includes its attachments but ignores unrelated files',async()=>{const f=fixture('permanent');f.files.push({id:'unrelated_1234567890',mimeType:'image/png',appProperties:{relayRole:'attachment',relayVersion:'1',relayTransfer:'someone-else'}});const result=await deleteTransfer(f.drive,{messageId:f.message.id,expectedMode:'permanent'});assert.equal(result.message,null);assert.deepEqual(f.writes.map(file=>file.id),['photo_1234567890','other_1234567890','manifest_1234567890']);assert.ok(f.writes.every(file=>file.method==='DELETE'));});
test('changed cleanup setting requires a new confirmation before any deletion',async()=>{const f=fixture('permanent');await assert.rejects(deleteTransfer(f.drive,{messageId:f.message.id,expectedMode:'trash'}),/setting changed/);assert.equal(f.writes.length,0);});
test('missing attachment IDs and unrelated transfer IDs cannot delete arbitrary files',async()=>{const f=fixture();await assert.rejects(deleteTransfer(f.drive,{messageId:f.message.id,fileId:'external_1234567890',expectedMode:'trash'}),/no longer part/);await assert.rejects(deleteTransfer(f.drive,{messageId:'external_1234567890',expectedMode:'trash'}),/no longer available/);assert.equal(f.writes.length,0);});

test('browser and Windows history caches reload edited transfer manifests',async()=>{
 const {BrowserDrive}=await import('../web/drive.ts');const {DriveClient}=await import('../desktop/drive.mjs');
 for(const Client of [BrowserDrive,DriveClient]){
  let revision='first',downloads=0;let value={version:1,id:'message_1234567890',text:'Caption',createdAt:new Date().toISOString(),target:'all',sender:{deviceId:'test',name:'Test',platform:'windows'},attachments:[{id:'photo_1234567890',name:'photo.png',mimeType:'image/png',size:100}]};
  const fetchImpl=async url=>{if(new URL(url).pathname.endsWith('/files'))return Response.json({files:[{id:'manifest_1234567890',modifiedTime:revision}]});downloads++;return Response.json(value);};
  const drive=Client===BrowserDrive?new Client(()=> 'synthetic',{fetchImpl}):new Client({accessToken:async()=> 'synthetic'},{fetchImpl});
  let result=await drive.messages();assert.equal(result.records[0].attachments.length,1);result=await drive.messages(result.cache);assert.equal(downloads,1);
  revision='second';value={...value,attachments:[]};result=await drive.messages(result.cache);assert.equal(result.records[0].attachments.length,0);assert.equal(downloads,2);
 }
});
