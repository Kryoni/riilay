import { chromium, webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DriveClient } from '../desktop/drive.mjs';
const engine=process.env.RELAY_WEB_BROWSER==='webkit'?'webkit':'chromium';
const directory=path.resolve('web-dist'), artifacts=path.resolve(`qa-artifacts/web-${engine}`);
await mkdir(artifacts,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf'};
const headers=await readFile(path.join(directory,'_headers'),'utf8');
const csp=headers.split('\n').find(line=>line.includes('Content-Security-Policy:')).split('Content-Security-Policy: ')[1].trim();
const server=createServer(async(req,res)=>{
  try {
    const name=new URL(req.url,'http://localhost').pathname;
    const filename=path.resolve(directory,'.'+decodeURIComponent(name==='/'?'/index.html':name));
    if(!filename.startsWith(directory+path.sep))throw Error('outside web root');
    const content=await readFile(filename);
    res.writeHead(200,{'Content-Type':types[path.extname(filename)]||'application/octet-stream','Content-Security-Policy':csp,'Cross-Origin-Opener-Policy':'same-origin-allow-popups','Cache-Control':'no-cache'});res.end(content);
  } catch {res.writeHead(404);res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await (engine==='webkit'?webkit.launch({headless:true}):chromium.launch({channel:'chrome',headless:true}));
const errors=[], checks=[];
let activePage;
let account='account-A', nextId=0, denyUploads=false;
const accounts=new Map();
const filesFor=()=>{if(!accounts.has(account))accounts.set(account,new Map());return accounts.get(account);};
const knownId=()=>`drive_mock_${String(++nextId).padStart(10,'0')}`;
function unpack(body,contentType) {
  const boundary=contentType.split('boundary=')[1];
  const separator=Buffer.from(`\r\n--${boundary}\r\n`);
  const first=body.indexOf(Buffer.from('\r\n\r\n'))+4;
  const split=body.indexOf(separator,first);
  const metadata=JSON.parse(body.subarray(first,split).toString());
  const dataStart=body.indexOf(Buffer.from('\r\n\r\n'),split+separator.length)+4;
  const end=body.lastIndexOf(Buffer.from(`\r\n--${boundary}--`));
  return {metadata,bytes:body.subarray(dataStart,end)};
}
async function mock(route) {
  const request=route.request(),url=new URL(request.url()),method=request.method();
  const headers=request.headers(); assert.equal(headers.authorization,'Bearer mock-access-token');
  const reply=(json,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(json)});
  const files=filesFor();
  if(url.pathname==='/oauth2/v3/userinfo')return reply({sub:account,name:account==='account-A'?'Test Person':'Other Person',email:`${account}@example.test`});
  if(url.pathname.endsWith('/generateIds'))return reply({ids:Array.from({length:Number(url.searchParams.get('count'))},knownId)});
  if(url.pathname==='/drive/v3/files' && method==='GET') {
    const q=url.searchParams.get('q');return reply({files:[...files.values()].filter(file=>q.includes('relayRoot')?file.appProperties?.relayRoot==='1':q.includes('in parents')?file.parents?.some(id=>q.includes(id)):file.appProperties?.relayRole==='message').map(({bytes,...metadata})=>metadata).reverse()});
  }
  if(url.pathname==='/drive/v3/files' && method==='POST') {const metadata=request.postDataJSON();files.set(metadata.id,{...metadata,createdTime:new Date().toISOString()});return reply({id:metadata.id});}
  if(url.pathname.startsWith('/drive/v3/files/')) {
    const file=files.get(url.pathname.split('/').pop());if(!file)return reply({error:{}},404);
    if(url.searchParams.get('alt')==='media')return route.fulfill({status:200,contentType:file.mimeType,body:file.bytes});
    const {bytes,...metadata}=file;return reply(metadata);
  }
  if(url.pathname==='/upload/drive/v3/files' && method==='POST') {
    if(denyUploads)return reply({error:{}},403);
    const {metadata,bytes}=unpack(request.postDataBuffer(),headers['content-type']);
    if(files.has(metadata.id))return reply({error:{}},409);
    const file={...metadata,size:String(bytes.length),createdTime:new Date().toISOString(),bytes};files.set(file.id,file);const {bytes:_,...result}=file;return reply(result);
  }
  throw Error(`Unhandled mock Drive request ${method} ${url}`);
}
try {
  const context=await browser.newContext({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',isMobile:true,hasTouch:true,serviceWorkers:'allow',acceptDownloads:true});
  await context.addInitScript(()=>{
    window.__copied='';window.__shared=null;
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.__copied=value;},write:async()=>{window.__copied='image';}}});
    Object.defineProperty(navigator,'share',{value:async value=>{window.__shared={text:value.text,files:value.files?.map(file=>({name:file.name,size:file.size}))};}});
    Object.defineProperty(navigator,'canShare',{value:()=>true});
  });
  await context.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'text/javascript',body:`window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:options=>({requestAccessToken:()=>{window.__popupWasUserActivated=navigator.userActivation?.isActive ?? !!window.event?.isTrusted;setTimeout(()=>options.callback({access_token:'mock-access-token',expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'}),0);}})}}};`}));
  await context.route('https://www.googleapis.com/**',async route=>{try{await mock(route);}catch(error){console.log('Mock route error:',route.request().method(),new URL(route.request().url()).pathname,error.message);await route.abort();}});
  const page=await context.newPage();activePage=page;page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.getByRole('button',{name:'Continue with Google',exact:true}).waitFor();
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.screenshot({path:path.join(artifacts,'iphone-welcome.png')});
  await page.getByRole('button',{name:'Try it on this device'}).click();
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('A demo note that survives closing.');
  await page.getByRole('button',{name:'Send message',exact:true}).click();
  await page.locator('article').getByText('A demo note that survives closing.',{exact:true}).waitFor();
  await page.reload();await page.getByRole('button',{name:'Try it on this device'}).click();await page.locator('article').getByText('A demo note that survives closing.',{exact:true}).waitFor();checks.push('demo persists across reload');
  const phoneComposer=page.getByRole('textbox',{name:'Message',exact:true});
  assert.equal(await phoneComposer.getAttribute('inputmode'),'text');
  assert.equal(await phoneComposer.getAttribute('enterkeyhint'),'send');
  await phoneComposer.fill('Phone keyboard message');await phoneComposer.press('Shift+Enter');
  await phoneComposer.pressSequentially('Second line');
  assert.equal(await phoneComposer.inputValue(),'Phone keyboard message\nSecond line');
  assert.equal(await page.locator('article').getByText('Phone keyboard message\nSecond line',{exact:true}).count(),0);
  await phoneComposer.press('Enter');
  await page.locator('article').getByText('Phone keyboard message\nSecond line',{exact:true}).waitFor();
  assert.equal(await phoneComposer.inputValue(),'');
  checks.push('phone text keyboard sends with Enter while Shift+Enter preserves multiline drafts');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('textbox',{name:'Google Web Client ID'}).fill('1234567890-relaymock.apps.googleusercontent.com');
  await page.getByRole('button',{name:'Save configuration',exact:true}).click();
  await page.waitForFunction(()=>!!window.google);
  await page.getByRole('button',{name:'Continue with Google',exact:true})[engine==='webkit'?'tap':'click']();
  await page.getByRole('heading',{name:'Your next thing goes here.'}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.refresh-button:disabled'));
  assert.equal(await page.evaluate(()=>window.__popupWasUserActivated),true);checks.push('Google popup preserves the original tap');
  assert.equal(await page.locator('article').getByText('A demo note that survives closing.',{exact:true}).count(),0);checks.push('demo and Google account histories stay separate');
  const png=await readFile('web/public/icons/icon-192.png');
  const pickerEvent=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Attach photos or files',exact:true}).click();const chooser=await pickerEvent;assert.equal(chooser.isMultiple(),true);assert.equal(await page.getByRole('menu').count(),0);checks.push('attachment button opens the system picker directly');
  await chooser.setFiles([{name:'test-photo.png',mimeType:'image/png',buffer:png},{name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('Phone attachment bytes')}]);
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Phone to Windows. <script>not HTML</script>');
  await page.getByRole('button',{name:'Send message',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.delivery-sent').length>0);
  const desktop=new DriveClient({accessToken:async()=> 'synthetic'}, {fetchImpl:async url=>{
    const parsed=new URL(url),files=filesFor();
    if(parsed.pathname==='/drive/v3/files')return Response.json({files:[...files.values()].filter(file=>file.appProperties?.relayRole==='message').map(({bytes,...metadata})=>metadata)});
    return new Response(files.get(parsed.pathname.split('/').pop()).bytes);
  }});
  const received=await desktop.messages();assert.equal(received.records[0].target,'all');assert.equal(received.records[0].sender.platform,'iphone');assert.equal(received.records[0].attachments.length,2);assert.equal(received.records[0].text,'Phone to Windows. <script>not HTML</script>');checks.push('phone records are read by the actual Windows Drive client');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const expectedBytes=[...filesFor().values()].filter(file=>file.parents?.length).reduce((sum,file)=>sum+Number(file.size||0),0);assert.equal(await page.getByRole('status',{name:'riilay folder storage'}).getAttribute('title'),`${expectedBytes.toLocaleString()} bytes in riilay (1 GB = 1,000,000,000 bytes)`);checks.push('Settings storage counter matches uploaded folder file sizes');await page.getByRole('button',{name:'Close settings',exact:true}).click();
  const windowsId=knownId(),windowsFileId=knownId();const windowsBytes=Buffer.from('Windows attachment bytes');
  const fromWindows={version:1,id:crypto.randomUUID(),createdAt:new Date().toISOString(),text:'From your Windows laptop',target:'iphone',sender:{deviceId:crypto.randomUUID(),name:'My Windows laptop',platform:'windows'},attachments:[{id:windowsFileId,name:'from-windows.txt',size:windowsBytes.length,mimeType:'text/plain'}]};
  filesFor().set(windowsFileId,{id:windowsFileId,name:'from-windows.txt',size:String(windowsBytes.length),mimeType:'text/plain',appProperties:{relayRole:'attachment'},bytes:windowsBytes});
  filesFor().set(windowsId,{id:windowsId,appProperties:{relayRole:'message',relayVersion:'1'},mimeType:'application/json',bytes:Buffer.from(JSON.stringify(fromWindows))});
  await page.getByRole('button',{name:'Refresh transfers'}).click();await page.locator('article').getByText('From your Windows laptop',{exact:true}).waitFor();checks.push('Windows transfers appear after refreshing the phone');
  await page.locator('.attachment').filter({has:page.getByText('from-windows.txt',{exact:true})}).click({button:'right'});
  await page.getByRole('button',{name:'Copy text',exact:true}).click();assert.equal(await page.evaluate(()=>window.__copied),'From your Windows laptop');
  await page.getByRole('button',{name:'Save / share',exact:true}).waitFor();await page.waitForFunction(()=>!document.querySelector('.action-sheet button:disabled'));
  await page.getByRole('button',{name:'Save / share',exact:true}).click();assert.equal((await page.evaluate(()=>window.__shared)).files[0].name,'from-windows.txt');checks.push('copy and prepared file share actions work');
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download file',exact:true}).click();const download=await downloadPromise;assert.equal(download.suggestedFilename(),'from-windows.txt');assert.deepEqual(await readFile(await download.path()),windowsBytes);checks.push('download matches the original Windows attachment');
  await page.locator('.attachment').filter({has:page.getByText('test-photo.png',{exact:true})}).click({button:'right'});await page.getByRole('button',{name:'Copy image',exact:true}).click();await page.waitForFunction(()=>window.__copied==='image');await page.getByRole('button',{name:'Close actions'}).click();
  await page.getByRole('button',{name:'View test-photo.png'}).click();await page.getByRole('button',{name:'Close photo'}).click();checks.push('photo preview, image copy, and close work');
  assert.equal(await page.locator('select').count(),0);assert.equal(await page.locator('.filter-tabs').count(),0);
  await page.getByRole('button',{name:'Search transfers',exact:true}).click();await page.getByRole('textbox',{name:'Search text or filenames'}).fill('from-windows.txt');await page.locator('article').getByText('From your Windows laptop',{exact:true}).waitFor();assert.equal(await page.locator('article').getByText('Phone to Windows. <script>not HTML</script>',{exact:true}).count(),0);await page.getByRole('textbox',{name:'Search text or filenames'}).press('Escape');assert.equal(await page.getByRole('textbox',{name:'Search text or filenames'}).count(),0);await page.locator('article').getByText('Phone to Windows. <script>not HTML</script>',{exact:true}).waitFor();checks.push('inline filename search closes and clears with Escape');
  await page.locator('.conversation').evaluate(el=>{el.style.maxHeight='180px';el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  await page.getByRole('button',{name:'Jump to latest messages',exact:true}).waitFor();
  const beforeIncoming=await page.locator('.conversation').evaluate(el=>el.scrollTop);
  const incoming={...fromWindows,id:crypto.randomUUID(),text:'https://example.com/new-transfer',createdAt:new Date(Date.now()+1000).toISOString(),attachments:[]};
  const incomingId=knownId();filesFor().set(incomingId,{id:incomingId,appProperties:{relayRole:'message',relayVersion:'1'},mimeType:'application/json',bytes:Buffer.from(JSON.stringify(incoming))});
  await page.getByRole('button',{name:'Refresh transfers'}).click();await page.locator('.new-badge').waitFor();
  assert.ok(Math.abs(await page.locator('.conversation').evaluate(el=>el.scrollTop)-beforeIncoming)<3);
  assert.equal(await page.locator('a.link-card').getAttribute('href'),incoming.text);
  await page.getByRole('button',{name:'Jump to latest messages',exact:true}).click();await page.locator('.new-badge').waitFor({state:'hidden'});
  await page.locator('article').filter({has:page.locator('a.link-card')}).getByRole('button',{name:'Copy message',exact:true}).click();assert.equal(await page.evaluate(()=>window.__copied),incoming.text);
  await page.locator('.conversation').evaluate(el=>{el.style.maxHeight='';});
  const quickDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Download from-windows.txt',exact:true}).click();assert.deepEqual(await readFile(await (await quickDownload).path()),windowsBytes);
  checks.push('incoming transfers preserve reading position, show New, and provide working link, Copy and Save actions');
  const textCard=page.locator('article').filter({has:page.locator('a.link-card')});
  await textCard.getByRole('button',{name:'Share message',exact:true}).click();assert.equal((await page.evaluate(()=>window.__shared)).text,incoming.text);
  await page.getByRole('button',{name:'Copy image test-photo.png',exact:true}).click();await page.waitForFunction(()=>window.__copied==='image');
  const touchButton=await page.getByRole('button',{name:'Share from-windows.txt',exact:true}).boundingBox();assert.ok(touchButton.width>=36&&touchButton.height>=36);
  await page.getByRole('button',{name:'Share from-windows.txt',exact:true}).click();await page.getByRole('button',{name:'Share from-windows.txt',exact:true}).click();assert.equal((await page.evaluate(()=>window.__shared)).files[0].name,'from-windows.txt');
  assert.equal(await page.locator('.quick-actions,.file-save,.message-menu').count(),0);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()),'#c15f3c');
  assert.ok(await page.evaluate(()=>getComputedStyle(document.body).fontFamily.includes('Comfortaa')));
  assert.ok(await page.evaluate(()=>{const f=document.querySelector('.conversation').getBoundingClientRect(),h=document.querySelector('.app-header').getBoundingClientRect(),c=document.querySelector('.composer').getBoundingClientRect();return f.top>=h.bottom&&f.bottom<=c.top;}));
  checks.push('orange Comfortaa design, visible 36px touch tools, real text/file sharing and image copy, and scrollbar clear of header and composer');
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('button',{name:'Open recent file from-windows.txt',exact:true}).click();
  await page.getByRole('dialog',{name:'Transfer actions'}).waitFor();await page.getByRole('button',{name:'Download file',exact:true}).waitFor();await page.getByRole('button',{name:'Close actions'}).click();
  assert.equal(await page.locator('.recent-file').first().getAttribute('aria-label'),'Open recent file from-windows.txt');
  await page.setViewportSize({width:390,height:844});
  checks.push('recent files derive from real attachment history, newest first, and open working file actions');
  denyUploads=true;
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Retry this exact transfer');await page.getByRole('button',{name:'Send message',exact:true}).click();await page.getByRole('button',{name:'Retry',exact:true}).waitFor();
  const reserved=nextId;await page.reload();await page.locator('article').getByText('Retry this exact transfer',{exact:true}).waitFor();await page.getByRole('button',{name:'Reconnect',exact:true}).click();await page.getByRole('button',{name:'Refresh transfers'}).waitFor();
  denyUploads=false;await page.getByRole('button',{name:'Retry',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.delivery-status.failed'));assert.equal(nextId,reserved);checks.push('failed uploads survive reload and retry with the same reserved IDs');
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Keep this unsent draft');
  await page.locator('input[type=file]').first().setInputFiles({name:'unsent-draft.txt',mimeType:'text/plain',buffer:Buffer.from('Unsent attachment bytes')});
  await page.getByRole('button',{name:'Remove unsent-draft.txt'}).waitFor();await page.waitForTimeout(550);await page.reload();await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Keep this unsent draft');await page.getByRole('button',{name:'Remove unsent-draft.txt'}).waitFor();checks.push('unsent text and attachment drafts persist');
  await page.getByRole('button',{name:'Reconnect',exact:true}).click();await page.screenshot({path:path.join(artifacts,'iphone-conversation.png')});
  const stored=await page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('relay-web-v1');request.onsuccess=()=>{const db=request.result,r=db.transaction('records').objectStore('records').getAll();r.onsuccess=()=>{resolve(JSON.stringify(r.result));db.close();};r.onerror=reject;};}));
  assert.ok(!stored.includes('mock-access-token'));checks.push('Google access tokens are absent from persistent storage');
  await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Sign out on this device'}).click();await page.getByRole('button',{name:'Close settings'}).click();account='account-B';await page.getByRole('button',{name:'Continue with Google',exact:true})[engine==='webkit'?'tap':'click']();await page.getByRole('heading',{name:'Your next thing goes here.'}).waitFor();assert.equal(await page.locator('article').getByText('From your Windows laptop',{exact:true}).count(),0);checks.push('Google account isolation after sign-out');
  for(const width of [320,390,768,1000,1280,1440,1920,2560]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const shell=await page.locator('.web-shell').boundingBox();assert.equal(shell.x,0);assert.equal(shell.width,width);
    const bottom=await page.locator('.composer').boundingBox();assert.ok(bottom.y+bottom.height<=844);
  }
  checks.push('320–2560px layouts fill the viewport and keep the composer visible without horizontal overflow');
  for (const width of [320,390,768,1000,1440]) {
    await page.setViewportSize({width,height:844});await page.waitForTimeout(100);
    assert.equal(await page.locator('.workspace-nav').isVisible(),width>=900);
    assert.equal(await page.locator('.recent-files').isVisible(),width>=1280);
    assert.equal(await page.locator('.compact-header').count(),width<900?1:0);
    await page.getByRole('button',{name:'Search transfers',exact:true}).click();
    const bounds=await page.getByRole('textbox',{name:'Search text or filenames'}).boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);
    await page.getByRole('textbox',{name:'Search text or filenames'}).press('Escape');
    assert.ok(await page.evaluate(()=>{const feed=document.querySelector('.conversation').getBoundingClientRect(),top=document.querySelector('.top-stack').getBoundingClientRect(),bottom=document.querySelector('.composer').getBoundingClientRect();return feed.top>=top.bottom&&feed.bottom<bottom.top;}));
  }
  checks.push('responsive left controls and right recent-files panel, compact phone header, and unobscured scrollbar');

  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);await page.reload();await page.getByText('Offline. New sends stay on this device until connected.',{exact:true}).waitFor();
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Offline queued note');await page.getByRole('button',{name:'Send message',exact:true}).click();await page.getByText('Queued on this device · Not in Drive yet',{exact:true}).waitFor();
  await context.setOffline(false);await page.getByRole('button',{name:'Reconnect',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.delivery-sent').length>0);checks.push('offline shell, local queue, and upload after reconnect');
  await context.close();
  const desktopContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'allow'});
  const laptop=await desktopContext.newPage();activePage=laptop;laptop.on('pageerror',error=>errors.push(error.message));
  await laptop.goto(origin);await laptop.getByRole('button',{name:'Try it on this device'}).click();
  await laptop.getByRole('heading',{name:'Welcome to your conversation.'}).waitFor();
  assert.equal(await laptop.getByRole('navigation',{name:'Workspace'}).count(),0);assert.equal(await laptop.getByRole('complementary',{name:'Recent files'}).count(),1);assert.equal(await laptop.locator('.aurora i').count(),3);
  await laptop.screenshot({path:path.join(artifacts,'desktop-conversation.png')});
  const box=await laptop.locator('.composer').boundingBox();assert.ok(box.y+box.height<=900);
  await laptop.getByRole('button',{name:'Change theme'}).click();
  assert.equal(await laptop.locator('html').getAttribute('data-theme'),'dark');
  await laptop.screenshot({path:path.join(artifacts,'desktop-dark.png')});
  await laptop.reload();assert.equal(await laptop.locator('html').getAttribute('data-theme'),'dark');
  await laptop.getByRole('button',{name:'Try it on this device'}).click();
  await laptop.getByRole('button',{name:'Change theme'}).click();
  checks.push('orange glass workspace, bundled Comfortaa and persistent system/light/dark appearance');
  await laptop.getByRole('textbox',{name:'Message',exact:true}).fill('From the laptop website');await laptop.getByRole('textbox',{name:'Message',exact:true}).press('Enter');await laptop.locator('article').getByText('From the laptop website',{exact:true}).waitFor();
  assert.equal(await laptop.locator('.presence,.message-avatar,article .message-meta>span').count(),0);
  await laptop.waitForFunction(()=>!document.querySelector('.new-drop'));
  await laptop.getByRole('textbox',{name:'Message',exact:true}).focus();await laptop.mouse.move(0,0);await laptop.waitForTimeout(180);
  assert.equal(await laptop.locator('article>.message-content>.card-tools').first().evaluate(el=>getComputedStyle(el).opacity),'0');
  await laptop.getByRole('button',{name:'Copy message',exact:true}).first().focus();await laptop.waitForTimeout(180);
  assert.equal(await laptop.locator('article>.message-content>.card-tools').first().evaluate(el=>getComputedStyle(el).opacity),'1');
  checks.push('desktop toolbar hides without hover and appears for keyboard focus; new-card animation expires');
  assert.equal(await laptop.locator('select').count(),0);assert.equal(await laptop.getByRole('button',{name:'photos',exact:true}).count(),0);
  await laptop.locator('article').first().click({button:'right'});await laptop.getByRole('dialog',{name:'Transfer actions'}).waitFor();await laptop.getByRole('button',{name:'Copy text',exact:true}).waitFor();await laptop.getByRole('button',{name:'Close actions'}).click();
  checks.push('desktop Enter-to-send, private device identity, and right-click actions');
  for(let i=0;i<8;i++) {
    await laptop.getByRole('textbox',{name:'Message',exact:true}).fill(`History ${i}\n`+'A longer conversation.\n'.repeat(8));
    await laptop.getByRole('textbox',{name:'Message',exact:true}).press('Enter');
    await laptop.locator('article').getByText(`History ${i}\n`+'A longer conversation.\n'.repeat(8),{exact:true}).waitFor();
  }
  for(const width of [1440,390]) {
    await laptop.setViewportSize({width,height:width===390?844:900});
    await laptop.locator('.conversation').evaluate(el=>{el.scrollTop=0;});
    await laptop.getByRole('button',{name:'Jump to latest messages',exact:true}).waitFor();
    assert.equal(await laptop.getByRole('button',{name:'Jump to latest messages',exact:true}).evaluate(el=>{
      el.click();return document.querySelector('.conversation').style.overflow;
    }),'hidden');
    await laptop.waitForFunction(()=>document.querySelector('.conversation').style.overflow==='');
    await laptop.waitForFunction(()=>{const el=document.querySelector('.conversation');return el.scrollHeight-el.clientHeight-el.scrollTop<3;});
    assert.equal(await laptop.getByRole('button',{name:'Jump to latest messages',exact:true}).count(),0);
    await laptop.locator('.conversation').evaluate(el=>{el.scrollTop=0;});
    await laptop.getByRole('button',{name:'Jump to latest messages',exact:true}).waitFor();
    await laptop.locator('.conversation').evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await laptop.getByRole('button',{name:'Jump to latest messages',exact:true}).waitFor({state:'hidden'});
  }
  await laptop.setViewportSize({width:1440,height:900});
  checks.push('desktop and phone jump arrow cancels scrolling momentum and hides at the bottom');
  await laptop.locator('.conversation').evaluate(el=>{el.scrollTop=0;});await laptop.waitForTimeout(100);
  await laptop.getByRole('textbox',{name:'Message',exact:true}).fill('Newest message');await laptop.getByRole('textbox',{name:'Message',exact:true}).press('Enter');
  await laptop.locator('article').getByText('Newest message',{exact:true}).waitFor();
  await laptop.waitForFunction(()=>{const el=document.querySelector('.conversation');return el.scrollHeight-el.clientHeight-el.scrollTop<3;});
  await laptop.locator('article').last().evaluate(el=>{el.style.paddingBottom='250px';});
  await laptop.waitForFunction(()=>{const el=document.querySelector('.conversation');return el.scrollHeight-el.clientHeight-el.scrollTop<3;});
  await laptop.locator('article').last().evaluate(el=>{el.style.paddingBottom='';});
  checks.push('sending returns to the newest message and stays there after content resizing');
  await laptop.setViewportSize({width:390,height:844});
  const end=await laptop.locator('.composer-area').boundingBox();assert.ok(Math.abs(end.y+end.height-834)<2);
  await laptop.screenshot({path:path.join(artifacts,'iphone-simple-chat.png')});
  await laptop.setViewportSize({width:1440,height:900});
  await laptop.waitForFunction(()=>!document.querySelector('.new-drop'));await laptop.screenshot({path:path.join(artifacts,'desktop-simple-chat.png')});
  checks.push('floating phone composer stays within the viewport with the design gutter');
  await laptop.setViewportSize({width:390,height:844});
  await laptop.getByRole('button',{name:'Settings',exact:true}).click();
  await laptop.getByText('Phone layout details',{exact:true}).click();
  const layoutText=await laptop.locator('.phone-layout pre').textContent();
  const layout=JSON.parse(layoutText);
  assert.equal(layout.build,'phone-layout-8');
  assert.equal(layout.screen.length,2);
  assert.equal(layout.footer.bottom,834);
  assert.equal(layoutText.includes('Newest message'),false);
  assert.equal(layoutText.includes('Google'),false);
  await laptop.screenshot({path:path.join(artifacts,'phone-layout-readout.png')});
  await laptop.getByRole('button',{name:'Close settings',exact:true}).click();
  checks.push('phone layout readout reports geometry without account or conversation data');

  await laptop.setViewportSize({width:390,height:844});
  await laptop.getByRole('textbox',{name:'Message',exact:true}).fill('Keyboard draft');
  await laptop.evaluate(()=>{
    window.__keyboardHeight=480;window.__keyboardOffset=70;
    Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>window.__keyboardHeight});
    Object.defineProperty(window.visualViewport,'offsetTop',{configurable:true,get:()=>window.__keyboardOffset});
    // iOS can resize innerHeight as well; subtraction between the two fails.
    Object.defineProperty(window,'innerHeight',{configurable:true,get:()=>window.__keyboardHeight});
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await laptop.waitForFunction(()=>document.documentElement.dataset.keyboard==='true');
  const keyboardComposer=await laptop.locator('.composer').boundingBox();
  assert.ok(keyboardComposer.y>=70 && keyboardComposer.y+keyboardComposer.height<=550);
  assert.equal((await laptop.locator('.app-header').boundingBox()).y,10);
  // Reproduce transient keyboard pan from the recording. The header must not
  // drop, while the composer follows the available visual viewport bottom.
  for (const offset of [20,180,70,0]) {
    await laptop.evaluate(value=>{window.__keyboardOffset=value;window.visualViewport.dispatchEvent(new Event('scroll'));},offset);
    await laptop.waitForFunction(expected=>document.documentElement.style.getPropertyValue('--app-height')===`${expected}px`,480+offset);
    assert.equal((await laptop.locator('.app-header').boundingBox()).y,10);
    const movingComposer=await laptop.locator('.composer').boundingBox();
    assert.ok(movingComposer.y+movingComposer.height<=480+offset);
  }
  await laptop.evaluate(()=>{window.__keyboardOffset=70;window.visualViewport.dispatchEvent(new Event('scroll'));});
  assert.equal(await laptop.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Keyboard draft');
  await laptop.screenshot({path:path.join(artifacts,'phone-keyboard-simulated.png')});
  await laptop.getByRole('textbox',{name:'Message',exact:true}).evaluate(el=>el.blur());
  await laptop.evaluate(()=>{delete window.visualViewport.height;delete window.visualViewport.offsetTop;delete window.innerHeight;window.visualViewport.dispatchEvent(new Event('resize'));});
  await laptop.waitForFunction(()=>document.documentElement.dataset.keyboard==='false');
  const restoredComposer=await laptop.locator('.composer').boundingBox();assert.ok(restoredComposer.y+restoredComposer.height<=844);
  checks.push('simulated keyboard shrink and viewport pan preserve visible composer and draft');
  await laptop.evaluate(()=>{
    Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>600});
    Object.defineProperty(window.visualViewport,'offsetTop',{configurable:true,get:()=>70});
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await laptop.waitForFunction(()=>document.documentElement.dataset.keyboard==='false' && document.documentElement.style.getPropertyValue('--app-top')==='0px');
  const closedComposer=await laptop.locator('.composer-area').boundingBox();
  const closedHeader=await laptop.locator('.app-header').boundingBox();
  assert.ok(Math.abs(closedComposer.y+closedComposer.height-834)<2);
  assert.ok(Math.abs(closedHeader.y-10)<2);
  await laptop.screenshot({path:path.join(artifacts,'phone-keyboard-dismissed.png')});
  await laptop.evaluate(()=>{delete window.visualViewport.height;delete window.visualViewport.offsetTop;window.visualViewport.dispatchEvent(new Event('resize'));});
  checks.push('closed keyboard ignores stale viewport height and pan, with no bottom gap');

  await laptop.getByRole('textbox',{name:'Message',exact:true}).fill('Keep this draft while resizing');
  await laptop.setViewportSize({width:390,height:844});assert.equal(await laptop.getByRole('navigation',{name:'Workspace'}).count(),0);assert.equal(await laptop.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Keep this draft while resizing');
  await laptop.setViewportSize({width:1440,height:900});assert.equal(await laptop.getByRole('navigation',{name:'Workspace'}).count(),0);assert.equal(await laptop.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Keep this draft while resizing');
  checks.push('resizing switches desktop and phone layouts without losing the draft');

  const installed=await browser.newContext({viewport:{width:402,height:874},screen:{width:402,height:874},serviceWorkers:'block'});
  await installed.addInitScript(()=>{
    Object.defineProperty(navigator,'standalone',{configurable:true,get:()=>true});
    Object.defineProperty(navigator,'platform',{configurable:true,get:()=> 'iPhone'});
    Object.defineProperty(window,'innerHeight',{configurable:true,get:()=>812});
    Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>812});
  });
  const home=await installed.newPage();home.on('pageerror',error=>errors.push(error.message));
  await home.goto(origin);await home.getByRole('button',{name:'Try it on this device'}).click();
  // Supply the actual reported environment insets independently of Chromium's
  // zero desktop safe areas. Layout viewport remains the full device height.
  await home.addStyleTag({content:':root{--phone-safe-top:62px;--phone-safe-bottom:34px}'});
  await home.evaluate(()=>window.dispatchEvent(new Event('resize')));
  await home.waitForFunction(()=>document.documentElement.dataset.statusOutsidePage==='false');
  await home.getByRole('textbox',{name:'Message',exact:true}).fill('Full Home Screen height');
  await home.getByRole('button',{name:'Send message',exact:true}).click();
  await home.locator('article').getByText('Full Home Screen height',{exact:true}).waitFor();
  const installedShell=await home.locator('.web-shell').boundingBox();
  const installedComposer=await home.locator('.composer').boundingBox();
  const installedHeader=await home.locator('.app-header').boundingBox();
  assert.equal(installedShell.height,874);
  assert.ok(installedComposer.y+installedComposer.height<=838 && installedComposer.y+installedComposer.height>=820);
  assert.ok(installedHeader.y>=62 && installedHeader.y<80);
  const installedBrand=await home.locator('.relay-logo-tile').boundingBox();
  assert.ok(installedBrand.y>=62);
  assert.equal(await home.evaluate(()=>document.documentElement.dataset.iosHomeScreen),'true');
  assert.equal(await home.locator('.status-bar-background').count(),0);
  assert.equal(await home.locator('.message-text').first().evaluate(el=>getComputedStyle(el).fontSize),'15px');
  assert.equal(await home.locator('.composer textarea').evaluate(el=>getComputedStyle(el).fontSize),'16px');
  await home.screenshot({path:path.join(artifacts,'iphone-measured-insets.png')});
  await home.addStyleTag({content:':root{--phone-safe-top:0px;--phone-safe-bottom:0px}'});
  assert.equal((await home.locator('.app-header').boundingBox()).y,10);
  assert.ok(Math.abs(874-(await home.locator('.composer').boundingBox()).y-(await home.locator('.composer').boundingBox()).height-10)<2);
  await installed.close();
  checks.push('measured 874px Home Screen with 812px visual viewport fills the screen and keeps controls outside status area');
  // Fresh install: iOS reserves 62px outside the page, reports top inset zero,
  // and gives 812px usable height even though the large viewport is 874px.
  const freshInstall=await browser.newContext({viewport:{width:402,height:812},screen:{width:402,height:874},serviceWorkers:'block'});
  await freshInstall.addInitScript(()=>{
    Object.defineProperty(navigator,'standalone',{configurable:true,get:()=>true});
    Object.defineProperty(navigator,'platform',{configurable:true,get:()=> 'iPhone'});
    const original=HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect=function(){
      if(this.style.width==='0px' && this.style.height==='100lvh')return new DOMRect(0,0,0,874);
      return original.call(this);
    };
  });
  const fresh=await freshInstall.newPage();fresh.on('pageerror',error=>errors.push(error.message));
  await fresh.goto(origin);await fresh.getByRole('button',{name:'Try it on this device'}).click();
  await fresh.addStyleTag({content:':root{--phone-safe-top:0px;--phone-safe-bottom:34px}'});
  await fresh.evaluate(()=>window.dispatchEvent(new Event('resize')));
  await fresh.waitForFunction(()=>document.documentElement.dataset.statusOutsidePage==='true');
  assert.equal((await fresh.locator('.web-shell').boundingBox()).height,812);
  assert.equal((await fresh.locator('.app-header').boundingBox()).y,10);
  const freshComposer=await fresh.locator('.composer').boundingBox();
  assert.ok(Math.abs(freshComposer.y+freshComposer.height-776)<2);
  await fresh.screenshot({path:path.join(artifacts,'iphone-reinstalled-insets.png')});
  await fresh.getByRole('textbox',{name:'Message',exact:true}).fill('Fresh install keyboard draft');
  await fresh.evaluate(()=>{
    Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>480});
    Object.defineProperty(window.visualViewport,'offsetTop',{configurable:true,get:()=>20});
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await fresh.waitForFunction(()=>document.documentElement.dataset.keyboard==='true');
  assert.equal((await fresh.locator('.app-header').boundingBox()).y,10);
  const freshTyping=await fresh.locator('.composer').boundingBox();
  assert.ok(freshTyping.y+freshTyping.height<=500);
  await fresh.getByRole('textbox',{name:'Message',exact:true}).evaluate(el=>el.blur());
  await fresh.evaluate(()=>window.visualViewport.dispatchEvent(new Event('resize')));
  await fresh.waitForFunction(()=>document.documentElement.dataset.keyboard==='false');
  assert.equal((await fresh.locator('.web-shell').boundingBox()).height,812);
  assert.equal(await fresh.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Fresh install keyboard draft');
  await freshInstall.close();
  checks.push('fresh Home Screen install with zero top inset fits 812px usable viewport, including keyboard dismissal');
  await laptop.getByRole('textbox',{name:'Message',exact:true}).fill('');
  await laptop.locator('.web-shell').evaluate(el=>{const data=new DataTransfer();data.items.add(new File(['Dropped file bytes'],'dropped-test.txt',{type:'text/plain'}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));});
  await laptop.locator('article').getByText('dropped-test.txt',{exact:true}).waitFor();await laptop.waitForFunction(()=>!document.querySelector('.draft-attachments'));
  await laptop.getByRole('textbox',{name:'Message',exact:true}).evaluate(el=>{const data=new DataTransfer();data.items.add(new File(['Pasted file bytes'],'pasted-test.txt',{type:'text/plain'}));el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));});
  await laptop.locator('article').getByText('pasted-test.txt',{exact:true}).waitFor();await laptop.waitForFunction(()=>!document.querySelector('.draft-attachments'));
  checks.push('whole-window drop and clipboard files send through the real local queue');
  await desktopContext.close();
  assert.deepEqual(errors,[]);checks.push('no uncaught browser errors');
  console.log(JSON.stringify({engine,passed:checks.length,checks,artifacts},null,2));
} catch(error) {
  if(activePage) {await activePage.screenshot({path:path.join(artifacts,'failure.png')}).catch(()=>{});console.log((await activePage.locator('body').innerText().catch(()=>'' )).slice(-4000));}
  console.log(JSON.stringify({checks,errors}));throw error;
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
