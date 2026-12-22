import {chromium} from 'playwright';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {authRequest,seal} from '../worker/auth.mjs';
const origin='https://relay.example',env={APP_ORIGIN:origin,GOOGLE_CLIENT_ID:'123-test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only',SESSION_KEY:Buffer.alloc(32,4).toString('base64url')};
const profile={id:'device-account',email:'device@example.test',name:'Device account'};
let refreshes=0;
const google=async(url,options)=>{
  if(url.includes('/token')){refreshes++;return Response.json({access_token:'test-access',expires_in:3600});}
  return Response.json({sub:profile.id,...profile});
};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const browser=await chromium.launch({channel:'chrome',headless:true});
async function context(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await ctx.route(origin+'/**',async route=>{
    const request=route.request();const url=new URL(request.url());
    if(url.pathname.startsWith('/api/')){
      const response=await authRequest(new Request(request.url(),{method:request.method(),headers:await request.allHeaders()}),env,google);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    const name=url.pathname==='/'?'/index.html':url.pathname;
    try{return route.fulfill({body:await readFile(path.resolve('web-dist','.'+name)),contentType:types[path.extname(name)]||'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}
  });
  await ctx.route('https://accounts.google.com/**',route=>route.fulfill({body:'',contentType:'text/javascript'}));
  await ctx.route('https://www.googleapis.com/**',route=>{
    const url=new URL(route.request().url());
    return route.fulfill({json:url.pathname.endsWith('/files')?{files:url.searchParams.get('q')?.includes('relayRoot')?[{id:'relay_root_12345',name:'riilay',mimeType:'application/vnd.google-apps.folder',appProperties:{relayRoot:'1'}}]:[]}:{}});
  });
  return ctx;
}
try{
  const signed=await context();
  await signed.addCookies([{name:'__Host-relay-session',value:await seal({profile,refreshToken:'test-refresh',exp:Date.now()+86400000},env,'__Host-relay-session'),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
  const page=await signed.newPage();await page.goto(origin);
  await page.locator('.app-header p:visible').filter({hasText:'Connected to Google Drive'}).waitFor();
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Saved on my device');await page.waitForTimeout(550);
  await page.reload();await page.locator('.app-header p:visible').filter({hasText:'Connected to Google Drive'}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Saved on my device');assert.ok(refreshes>=2);
  await page.waitForFunction(()=>!document.querySelector('.refresh-button')?.disabled);
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:/Sign out/}).click();await page.getByRole('button',{name:'Continue with Google',exact:true}).first().waitFor();
  assert.equal((await signed.cookies()).filter(c=>c.name==='__Host-relay-session').length,0);
  await page.reload();await page.getByRole('button',{name:'Continue with Google',exact:true}).first().waitFor();
  const fresh=await context();const visitor=await fresh.newPage();await visitor.goto(origin);
  await visitor.getByRole('button',{name:'Continue with Google',exact:true}).first().waitFor();
  assert.equal(await visitor.getByText('device@example.test',{exact:true}).count(),0);
  await mkdir('qa-artifacts',{recursive:true});await visitor.screenshot({path:'qa-artifacts/fresh-visitor-signed-out.png'});
  console.log('PASS: private session restores after reload, draft survives, sign-out clears cookie, fresh visitor is signed out.');
}finally{await browser.close();}
