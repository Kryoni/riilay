import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GoogleAuth, parseCredentials, pkce, loginSession } from '../desktop/oauth.mjs';
test('desktop OAuth JSON is required, embedded web credentials are rejected',()=>{
  assert.throws(()=>parseCredentials({web:{client_id:'123.apps.googleusercontent.com',client_secret:'secret'}}),/Desktop/);
  assert.deepEqual(parseCredentials({installed:{client_id:'123.apps.googleusercontent.com',client_secret:'secret'}}),{clientId:'123.apps.googleusercontent.com',clientSecret:'secret'});
});
test('PKCE uses random verifiers and the correct SHA256 challenge',()=>{
  const first=pkce(),second=pkce();assert.notEqual(first.verifier,second.verifier);assert.match(first.verifier,/^[\w-]{43}$/);assert.equal(first.challenge,createHash('sha256').update(first.verifier).digest('base64url'));
});
test('loopback listener rejects a forged callback then accepts the matching state',async()=>{
  const session=await loginSession('test.apps.googleusercontent.com',5000);const authorization=new URL(session.url);const callback=new URL(authorization.searchParams.get('redirect_uri'));
  try{
    assert.equal(callback.hostname,'127.0.0.1');assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
    callback.search=new URLSearchParams({state:'forged',code:'bad'}).toString();assert.equal((await fetch(callback)).status,400);
    callback.search=new URLSearchParams({state:authorization.searchParams.get('state'),code:'test-code'}).toString();assert.equal((await fetch(callback)).status,200);
    const result=await session.result;assert.equal(result.code,'test-code');assert.equal(result.redirectUri,authorization.searchParams.get('redirect_uri'));
  }finally{session.cancel();}
});
test('cancelled login closes the listener and rejects once',async()=>{const session=await loginSession('test',5000);session.cancel();await assert.rejects(session.result,/cancelled/);session.cancel();});
test('token refresh is coalesced and new refresh tokens are saved',async()=>{
  let calls=0;let saved;
  const auth=new GoogleAuth({credentials:{clientId:'client',clientSecret:'secret'},tokens:{refreshToken:'old',expiresAt:0},save:async value=>{saved=value;},fetchImpl:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,15));return Response.json({access_token:'access',refresh_token:'new',expires_in:3600});}});
  assert.deepEqual(await Promise.all([auth.accessToken(),auth.accessToken()]),['access','access']);assert.equal(calls,1);assert.equal(saved.refreshToken,'new');
});
test('denied Drive consent does not save an unusable Google session',async()=>{
  let saved=false;const auth=new GoogleAuth({credentials:{clientId:'c',clientSecret:'s'},save:async()=>{saved=true;},fetchImpl:async()=>Response.json({access_token:'a',scope:'openid email profile'})});
  await assert.rejects(auth.exchange({code:'c',verifier:'v',redirectUri:'http://127.0.0.1'}),/Drive access/);assert.equal(saved,false);
});
