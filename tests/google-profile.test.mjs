import test from 'node:test';
import assert from 'node:assert/strict';
import { googleProfilePicture } from '../web/google-profile.ts';
test('profile photos allow Google image URLs and reject arbitrary or unsafe origins',()=>{
  assert.equal(googleProfilePicture('https://lh3.googleusercontent.com/a/photo'),'https://lh3.googleusercontent.com/a/photo');
  for(const value of [null,'http://lh3.googleusercontent.com/photo','https://googleusercontent.com.evil.test/photo','javascript:alert(1)','https://user:password@lh3.googleusercontent.com/photo'])assert.equal(googleProfilePicture(value),undefined);
});
