import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authRequest,seal,open } from '../worker/auth.mjs';
const origin='https://relay.example';
const env={APP_ORIGIN:origin,GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',SESSION_KEY:Buffer.alloc(32,7).toString('base64url')};
const sessionName='__Host-relay-session',loginName='__Host-relay-login';
const profile=id=>({id,email:id+'@example.test',name:id});
const request=(path,cookie='',originHeader=origin)=>new Request(origin+path,{method:'POST',headers:{Cookie:cookie,Origin:originHeader,'X-Relay-Request':'1'}});
const google=async(url,options)=>{
  if(url.includes('/token')) {
    assert.equal(options.headers['Content-Type'],'application/x-www-form-urlencoded');
    assert.equal(options.redirect,'manual');
    const id=new URLSearchParams(options.body).get('refresh_token') || 'A';
    return Response.json({access_token:'access-'+id,refresh_token:'refresh-'+id,expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'});
  }
  const id=options.headers.Authorization.slice('Bearer access-'.length);
  return Response.json({sub:id,email:id+'@example.test',name:id});
};
test('configured website selects persistent redirect sign-in without exposing secrets',async()=>{
  const configured=await authRequest(new Request(origin+'/api/auth/config'),env,google);
  assert.deepEqual(await configured.json(),{persistent:true,signInFlow:'redirect',clientId:'client'});
  const fallback=await authRequest(new Request(origin+'/api/auth/config'),{...env,GOOGLE_CLIENT_SECRET:''},google);
  assert.deepEqual(await fallback.json(),{persistent:false,signInFlow:'token',clientId:'client'});
});
test('private sessions isolate accounts and an unrelated visitor gets no tokens',async()=>{
  const a=await seal({refreshToken:'A',profile:profile('A'),exp:Date.now()+60000},env,sessionName);
  const b=await seal({refreshToken:'B',profile:profile('B'),exp:Date.now()+60000},env,sessionName);
  assert.ok(!a.includes('refreshToken') && !a.includes('@example.test'));
  for(const [id,value] of [['A',a],['B',b]]) {
    const result=await authRequest(request('/api/auth/session',sessionName+'='+value),env,google);
    const body=await result.json(); assert.equal(body.profile.id,id);assert.equal(body.access_token,'access-'+id);
    assert.ok(!('refresh_token' in body));assert.equal(result.headers.get('Cache-Control'),'no-store');
  }
  assert.equal((await authRequest(request('/api/auth/session'),env,google)).status,401);
});
test('tampering, expiry, purpose substitution, and cross-site requests fail closed',async()=>{
  const session={refreshToken:'A',profile:profile('A'),exp:Date.now()+60000};
  const value=await seal(session,env,sessionName);
  assert.equal(await open(value,env,loginName),null);
  assert.equal(await open(await seal({...session,exp:0},env,sessionName),env,sessionName),null);
  assert.equal((await authRequest(request('/api/auth/session',sessionName+'='+value,'https://evil.example'),env,google)).status,403);
  const parts=value.split('.');parts[1]=(parts[1][0]==='a'?'b':'a')+parts[1].slice(1);
  assert.equal((await authRequest(request('/api/auth/session',sessionName+'='+parts.join('.')),env,google)).status,401);
});
test('sign-in uses PKCE and state and creates only a secure HttpOnly cookie',async()=>{
  const start=await authRequest(new Request(origin+'/api/auth/start'),env,google);
  const target=new URL(start.headers.get('Location'));
  assert.equal(target.hostname,'accounts.google.com');assert.equal(target.searchParams.get('code_challenge_method'),'S256');
  assert.equal(target.searchParams.get('access_type'),'offline');assert.equal(target.searchParams.get('redirect_uri'),origin+'/api/auth/callback');
  const login=start.headers.get('Set-Cookie').split(';')[0];
  const state=target.searchParams.get('state');
  const invalid=await authRequest(new Request(origin+'/api/auth/callback?code=x&state=wrong',{headers:{Cookie:login}}),env,google);
  assert.ok(!invalid.headers.get('Set-Cookie').includes(sessionName));
  const valid=await authRequest(new Request(origin+'/api/auth/callback?code=x&state='+state,{headers:{Cookie:login}}),env,google);
  const cookies=valid.headers.getSetCookie();assert.ok(cookies.some(c=>c.startsWith(sessionName+'=') && c.includes('HttpOnly; Secure; SameSite=Lax')));
  assert.equal(valid.headers.get('Location'),origin+'/');
  const saved=cookies.find(c=>c.startsWith(sessionName+'=')).split(';')[0];
  const refreshGoogle=async(url,options)=>url.includes('/token')?Response.json({access_token:'access-A',expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'}):google(url,options);
  for(let visit=0;visit<2;visit++){
    const restored=await authRequest(request('/api/auth/session',saved),env,refreshGoogle);
    assert.equal(restored.status,200);const body=await restored.json();assert.equal(body.profile.id,'A');assert.equal(body.access_token,'access-A');assert.equal(body.refresh_token,undefined);
  }
});
test('sign out clears this device cookie and identity mismatch rejects refresh',async()=>{
  const value=await seal({refreshToken:'B',profile:profile('A'),exp:Date.now()+60000},env,sessionName);
  assert.equal((await authRequest(request('/api/auth/session',sessionName+'='+value),env,google)).status,401);
  const out=await authRequest(request('/api/auth/logout',sessionName+'='+value),env,google);
  assert.equal(out.headers.get('Set-Cookie'),sessionName+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
});

test('disconnect revokes the persistent Google grant, clears cookie only on success, and rejects cross-site requests',async()=>{
  const value=await seal({refreshToken:'refresh-A',profile:profile('A'),exp:Date.now()+60000},env,sessionName);
  let calls=0;
  const revoke=async(url,options)=>{calls++;assert.equal(url,'https://oauth2.googleapis.com/revoke');assert.equal(new URLSearchParams(options.body).get('token'),'refresh-A');return new Response('',{status:200});};
  const success=await authRequest(request('/api/auth/revoke',sessionName+'='+value),env,revoke);
  assert.equal(success.status,200);assert.match(success.headers.get('Set-Cookie'),/Max-Age=0/);assert.equal(calls,1);
  const failure=await authRequest(request('/api/auth/revoke',sessionName+'='+value),env,async()=>new Response('',{status:400}));
  assert.equal(failure.status,502);assert.equal(failure.headers.get('Set-Cookie'),null);
  assert.equal((await authRequest(request('/api/auth/revoke',sessionName+'='+value,'https://evil.example'),env,revoke)).status,403);assert.equal(calls,1);
});
test('popup-only disconnect revokes supplied access token without returning it',async()=>{
  const req=new Request(origin+'/api/auth/revoke',{method:'POST',headers:{Origin:origin,'X-Relay-Request':'1','Content-Type':'application/json'},body:JSON.stringify({accessToken:'popup-access'})});
  const response=await authRequest(req,env,async(url,options)=>{assert.equal(new URLSearchParams(options.body).get('token'),'popup-access');return new Response('',{status:200});});
  assert.deepEqual(await response.json(),{ok:true});
  assert.equal((await authRequest(request('/api/auth/revoke'),env,google)).status,400);
});
