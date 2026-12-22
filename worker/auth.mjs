import { googleProfilePicture } from '../web/google-profile.ts';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SESSION = '__Host-relay-session', LOGIN = '__Host-relay-login';
const DAY = 86400;
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64 = text => Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const cookie = (name,value,age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const readCookie = (request,name) => (request.headers.get('Cookie') || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
const json = (value,status=200,headers={}) => Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function key(env) {
  const raw = unb64(env.SESSION_KEY);
  if (raw.length !== 32) throw new Error('Invalid session configuration');
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
export async function seal(value,env,purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(purpose)},await key(env),bytes);
  return b64(iv)+'.'+b64(new Uint8Array(encrypted));
}
export async function open(value,env,purpose) {
  if (!value || value.length > 4000) return null;
  try {
    const [iv,data,...extra] = value.split('.'); if (extra.length) return null;
    const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:new TextEncoder().encode(purpose)},await key(env),unb64(data));
    const result = JSON.parse(new TextDecoder().decode(plain));
    return result.exp > Date.now() ? result : null;
  } catch { return null; }
}
async function googleTokens(env,parameters,fetcher) {
  const response = await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,...parameters}).toString(),redirect:'manual',signal:AbortSignal.timeout(20000)});
  if (response.status >= 300 && response.status < 400) throw new Error('Unexpected Google redirect');
  const data = await response.json();
  if (!response.ok || typeof data.access_token !== 'string') {
    const error = new Error('Google authorization expired'); error.invalidGrant = data.error === 'invalid_grant'; error.reason = ['invalid_client','invalid_grant','invalid_request','unauthorized_client','invalid_scope','unsupported_grant_type'].includes(data.error) ? data.error : 'token_'+response.status; throw error;
  }
  if (data.scope && !data.scope.split(' ').includes(DRIVE_SCOPE)) throw new Error('Drive access not granted');
  return data;
}
async function profileFor(token,fetcher) {
  const response = await fetcher('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:`Bearer ${token}`},redirect:'manual',signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error('Could not verify Google account');
  const profile = await response.json();
  if (typeof profile.sub !== 'string' || typeof profile.email !== 'string') throw new Error('Incomplete Google account');
  const picture=googleProfilePicture(profile.picture);
  return {id:profile.sub,email:profile.email,name:String(profile.name || profile.email).slice(0,120),...(picture?{picture}:{})};
}
export async function authRequest(request,env,fetcher=fetch) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/auth/')) return null;
  const origin = env.APP_ORIGIN;
  if (!origin || url.origin !== origin) return json({error:'Unexpected site'},403);
  const configured = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_KEY);
  if (url.pathname === '/api/auth/config' && request.method === 'GET') return json({persistent:configured,signInFlow:configured?'redirect':'token',clientId:env.GOOGLE_CLIENT_ID || ''});
  if (!configured) return json({error:'Persistent sign-in is not configured'},503);
  if (request.method === 'POST' && (request.headers.get('Origin') !== origin || request.headers.get('X-Relay-Request') !== '1')) return json({error:'Invalid request origin'},403);
  if (url.pathname === '/api/auth/start' && request.method === 'GET') {
    if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({error:'Open riilay to sign in'},403);
    const state = random(), verifier = random();
    const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    const pending = await seal({state,verifier,exp:Date.now()+10*60*1000},env,LOGIN);
    const login = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    login.search = new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:origin+'/api/auth/callback',response_type:'code',scope:`openid email profile ${DRIVE_SCOPE}`,state,code_challenge:challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account'}).toString();
    return new Response(null,{status:302,headers:{Location:login.href,'Set-Cookie':cookie(LOGIN,pending,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  if (url.pathname === '/api/auth/callback' && request.method === 'GET') {
    const pending = await open(readCookie(request,LOGIN),env,LOGIN);
    const headers = new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Location':origin+'/?login=failed'});
    headers.append('Set-Cookie',cookie(LOGIN,'',0));
    if (pending && url.searchParams.get('state') === pending.state && url.searchParams.get('error') === 'org_internal') { headers.set('Location',origin+'/?login=failed&reason=org_internal'); return new Response(null,{status:302,headers}); }
    if (pending && url.searchParams.get('state') === pending.state && url.searchParams.get('error') === 'access_denied') { headers.set('Location',origin+'/?login=failed&reason=access_denied'); return new Response(null,{status:302,headers}); }
    if (!pending || url.searchParams.get('state') !== pending.state || !url.searchParams.get('code') || url.searchParams.has('error')) { headers.set('Location',origin+'/?login=failed&reason=state'); return new Response(null,{status:302,headers}); }
    let stage = 'token';
    try {
      const tokens = await googleTokens(env,{code:url.searchParams.get('code'),code_verifier:pending.verifier,redirect_uri:origin+'/api/auth/callback',grant_type:'authorization_code'},fetcher);
      stage = 'refresh'; if (typeof tokens.refresh_token !== 'string') throw new Error('No offline authorization');
      stage = 'profile';
      const profile = await profileFor(tokens.access_token,fetcher);
      stage = 'cookie';
      const session = await seal({refreshToken:tokens.refresh_token,profile,exp:Date.now()+30*DAY*1000},env,SESSION);
      headers.append('Set-Cookie',cookie(SESSION,session,30*DAY)); headers.set('Location',origin+'/');
    } catch (error) {
      const kind = /redirect/i.test(error.message) ? 'redirect' : /timeout|AbortSignal/i.test(error.message) ? 'timeout' : /JSON/i.test(error.message) ? 'json' : /fetch|network|connect/i.test(error.message) ? 'network' : 'exception';
      headers.set('Location',origin+'/?login=failed&reason='+encodeURIComponent(error.reason || stage+'_'+kind));
    }
    return new Response(null,{status:302,headers});
  }
  if (url.pathname === '/api/auth/revoke' && request.method === 'POST') {
    const session=await open(readCookie(request,SESSION),env,SESSION);
    let token=session?.refreshToken;
    if(!token){
      if(Number(request.headers.get('Content-Length')||0)>8192)return json({error:'Invalid request'},413);
      const reader=request.body?.getReader();let body='',length=0;const decoder=new TextDecoder();if(reader){try{for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>8192)return json({error:'Invalid request'},413);body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}}
      try{token=JSON.parse(body).accessToken;}catch{return json({error:'Invalid request'},400);}
    }
    if(typeof token!=='string'||!token||token.length>4096)return json({error:'Reconnect Google or remove access in your Google account settings.'},401);
    try{
      const response=await fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token}).toString(),redirect:'manual',signal:AbortSignal.timeout(20000)});
      if(!response.ok)return json({error:'Google access could not be revoked. Try again or remove access in your Google account settings.'},502);
      return json({ok:true},200,{'Set-Cookie':cookie(SESSION,'',0)});
    }catch{return json({error:'Could not reach Google. Your connection has not been removed.'},503);}
  }
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') return json({ok:true},200,{'Set-Cookie':cookie(SESSION,'',0)});
  if (url.pathname === '/api/auth/session' && request.method === 'POST') {
    const session = await open(readCookie(request,SESSION),env,SESSION);
    if (!session || typeof session.refreshToken !== 'string' || typeof session.profile?.id !== 'string') return json({error:'Sign in to connect'},401,{'Set-Cookie':cookie(SESSION,'',0)});
    try {
      const tokens = await googleTokens(env,{refresh_token:session.refreshToken,grant_type:'refresh_token'},fetcher);
      // Never mix local account history with a different Google identity.
      const profile = await profileFor(tokens.access_token,fetcher);
      if (profile.id !== session.profile.id) return json({error:'Account changed; sign in again'},401,{'Set-Cookie':cookie(SESSION,'',0)});
      return json({profile,access_token:tokens.access_token,expires_in:tokens.expires_in});
    } catch (error) {
      return json({error:'Reconnect Google to continue'},error.invalidGrant ? 401 : 503,error.invalidGrant ? {'Set-Cookie':cookie(SESSION,'',0)} : {});
    }
  }
  return json({error:'Not found'},404);
}
