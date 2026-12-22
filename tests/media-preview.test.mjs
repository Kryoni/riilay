import test from 'node:test';
import assert from 'node:assert/strict';
import {RelayService} from '../desktop/service.mjs';
test('video previews are bounded and unsupported files never read bytes',async()=>{
  const service=Object.create(RelayService.prototype);let reads=0;
  let file={id:'synthetic',size:1024,mimeType:'video/mp4'};
  service.attachment=()=>file;
  service.fileBytes=async(id,limit)=>{assert.equal(id,'synthetic');assert.equal(limit,64*1024**2);reads++;return Buffer.from('synthetic clip');};
  assert.equal(await service.preview('synthetic'),'data:video/mp4;base64,'+Buffer.from('synthetic clip').toString('base64'));assert.equal(reads,1);
  file={...file,size:65*1024**2};await assert.rejects(service.preview('synthetic'),/Download this larger video/);assert.equal(reads,1);
  file={...file,size:1,mimeType:'application/octet-stream'};assert.equal(await service.preview('synthetic'),null);assert.equal(reads,1);
});
