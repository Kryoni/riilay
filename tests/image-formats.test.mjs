import test from 'node:test';
import assert from 'node:assert/strict';
import {isHeicImage,isImageAttachment} from '../src/imageFormats.ts';
test('HEIC/HEIF recognition covers MIME types and filenames missing image metadata',()=>{
  for(const file of [{name:'Photo.HEIC',mimeType:'application/octet-stream'},{name:'photo.heif',mimeType:''},{name:'photo',mimeType:'image/heic'},{name:'photo',mimeType:'image/heif-sequence'},{name:'photo',mimeType:'image/x-heic'}]){
    assert.equal(isHeicImage(file),true);assert.equal(isImageAttachment(file),true);
  }
  assert.equal(isHeicImage({name:'note.heic.txt',mimeType:'text/plain'}),false);
  assert.equal(isImageAttachment({name:'movie.mp4',mimeType:'video/mp4'}),false);
  assert.equal(isImageAttachment({name:'photo.jpg',mimeType:'image/jpeg'}),true);
});
