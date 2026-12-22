import {webkit,chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
const root=path.resolve('ios-native/Relay/WebUI'),out=path.resolve('qa-artifacts/ios-main');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://local').pathname));if(!file.startsWith(root+path.sep))throw Error();const data=await readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.png':'image/png','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const engine=process.env.RELAY_WEB_BROWSER||'webkit';
const browser=await(engine==='webkit'?webkit.launch({headless:true}):chromium.launch({channel:'chrome',headless:true}));
const errors=[],checks=[];
try{
 const context=await browser.newContext({viewport:{width:397,height:851},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await context.addInitScript(()=>{
   window.calls=[];window.__qaState=null;
   window.webkit={messageHandlers:{riilay:{postMessage:async body=>{
     window.calls.push(body);
     if(body.action==='ready'&&window.__qaState)window.riilayReceive(window.__qaState);
     if(body.action==='draft'){window.__qaState.draft=body.text;window.__qaState.draftSequence=body.sequence;return body.text;}
     if(body.action==='linkPreview')throw Error('Preview unavailable');
     if(body.action==='older'){
       const batch=window.calls.filter(c=>c.action==='older').length;
       const older=Array.from({length:6},(_,i)=>({version:1,id:`older_${batch}_${i}`,text:`Older ${i}\n`+'Preserve this reading position. '.repeat(8),createdAt:'2026-10-12T12:00:00Z',sender:{deviceId:'windows',name:'Laptop',platform:'windows'},attachments:[],status:'sent'}));
       window.__qaState={...window.__qaState,loadingHistory:true};window.riilayReceive(window.__qaState);
       if(window.holdOlder)await new Promise(resolve=>window.releaseOlder=resolve);else await new Promise(resolve=>setTimeout(resolve,80));
       window.__qaState={...window.__qaState,messages:[...older,...window.__qaState.messages],revision:window.__qaState.revision+1,hasOlder:false,loadingHistory:false};
       window.riilayReceive(window.__qaState);
     }
     return null;
   }}}};
 });
 const thumbnail='data:image/png;base64,'+(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="360"><rect width="260" height="360" rx="20" fill="#f0a27c"/><rect x="18" y="18" width="224" height="44" rx="14" fill="#fff"/><text x="35" y="47" font-size="22">riilay</text><rect x="18" y="90" width="180" height="160" rx="18" fill="#f7f5f0"/><rect x="70" y="270" width="170" height="50" rx="16" fill="#c15f3c"/></svg>')).png().toBuffer()).toString('base64');
 await context.addInitScript(data=>{new MutationObserver(()=>{for(const image of document.images)if(image.src.startsWith('riilay-media:'))image.src=data;}).observe(document,{childList:true,subtree:true});},thumbnail);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin);await page.waitForFunction(()=>!!window.riilayReceive);
 const records=Array.from({length:6},(_,i)=>({version:1,id:`record_${i}`,text:i===5?'Latest message':`Message ${i}\n`+'The main screen matches the website. '.repeat(12),createdAt:'2026-10-14T12:00:00Z',sender:{deviceId:i===5?'phone':'windows',name:'Laptop',platform:i===5?'iphone':'windows'},attachments:[],status:'sent'}));
 records[4].attachments=[{id:'image_fixture_0001',name:'image.png',size:706300,mimeType:'image/png'},{id:'file_fixture_0001',name:'example.pdf',size:1946000,mimeType:'application/pdf'}];
 records[4].sender={deviceId:'phone',name:'My iPhone',platform:'iphone'};
 const state={messages:records,deviceID:'phone',draft:'',draftSequence:0,staged:[],dark:false,previews:false,foreground:true,hasOlder:true,loadingHistory:false,syncing:false,restoring:false,online:true,busy:false,revision:0};
 await page.evaluate(value=>{window.__qaState=value;window.riilayReceive(value);},state);
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);
 const distance=()=>page.locator('.conversation').evaluate(n=>n.scrollHeight-n.clientHeight-n.scrollTop);
 assert(await distance()<2);assert.equal(await page.locator('article').count(),6);assert.equal(await page.evaluate(()=>window.calls.filter(x=>x.action==='older').length),0);checks.push('Starts at latest six; no history prefetch');
 assert.equal(await page.getByRole('button',{name:/Load 6 older messages/}).count(),0);checks.push('No Load older button is displayed');
 await page.locator('.conversation').evaluate(n=>{n.scrollTop=n.scrollHeight-n.clientHeight-24;n.dispatchEvent(new Event('scroll'));});
 await page.getByRole('button',{name:'Scroll to latest messages'}).waitFor();
 assert(await distance()>20);checks.push('Arrow appears 24 pixels from bottom even when auto-follow was still enabled');
 await page.getByRole('button',{name:'Scroll to latest messages'}).evaluate(n=>n.click());await page.waitForTimeout(500);assert(await distance()<2);
 assert.equal(await page.getByRole('button',{name:'Refresh transfers'}).count(),0);
 assert.equal(await page.locator('.message-avatar').count(),0);
 assert.equal(await page.locator('.workspace-actions button').count(),3);
 assert.deepEqual(await page.locator('.workspace-actions button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['Search transfers','Recent files','Settings']);
 const headerControls=await page.locator('.workspace-actions button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return{x:r.x,right:r.right};}));
 assert(headerControls[1].x-headerControls[0].right>=9&&headerControls[2].x-headerControls[1].right>=9);checks.push('Header controls are Search, Recent Files, Settings with ten-point spacing');
 await page.getByRole('button',{name:'Search transfers',exact:true}).click();
 assert(await page.getByRole('textbox',{name:'Search text or filenames'}).evaluate(n=>n===document.activeElement));
 assert.equal(await page.getByRole('button',{name:'Clear and close search'}).count(),1);
 await page.getByRole('textbox',{name:'Search text or filenames'}).fill('Latest');assert.equal(await page.locator('article').count(),1);
 await page.getByRole('button',{name:'Clear and close search'}).click();checks.push('Search focuses immediately; one close; no refresh/avatar');
 const imageCard=page.locator('.photo-attachment');
 assert.equal(await imageCard.locator('.file-row,.file-icon,.file-copy').count(),0);
 await imageCard.getByRole('button',{name:'Save image to Photos',exact:true}).click();
 await page.getByRole('button',{name:'Download example.pdf',exact:true}).click();
 await page.getByRole('button',{name:'Share example.pdf',exact:true}).click();
 await page.getByRole('button',{name:'Preview example.pdf',exact:true}).click();
 assert(await page.evaluate(()=>['savePhoto','download','shareFile','preview'].every(action=>window.calls.some(c=>c.action===action))));checks.push('Images omit name/icon/size while document tiles and native Photos/Files/share/Quick Look actions remain');
 await imageCard.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,`${engine}-attachments.png`)});
 // A genuine touch tap must finish on the arrow before its exit animation
 // starts. Put an image directly underneath to catch retargeted/ghost clicks.
 await imageCard.locator('.photo-preview img').evaluate(n=>{
   const feed=document.querySelector('.conversation'),bar=document.querySelector('.composer-area').getBoundingClientRect();
   feed.dispatchEvent(new Event('touchstart'));feed.scrollTop+=n.getBoundingClientRect().top-(bar.top-110);feed.dispatchEvent(new Event('scroll'));
 });
 const touchArrow=page.getByRole('button',{name:'Scroll to latest messages'});await touchArrow.waitFor();
 const touchBox=await touchArrow.boundingBox();
 const covered=await page.evaluate(p=>{const arrow=document.querySelector('.jump-to-bottom');arrow.style.visibility='hidden';const hit=document.elementFromPoint(p.x,p.y)?.closest('.photo-preview');arrow.style.visibility='';return !!hit;},{x:touchBox.x+touchBox.width/2,y:touchBox.y+touchBox.height/2});
 assert(covered,'An image must be underneath the touch target');
 const previewsBefore=await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length);
 await page.touchscreen.tap(touchBox.x+touchBox.width/2,touchBox.y+touchBox.height/2);await page.waitForTimeout(520);
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length),previewsBefore);assert(await distance()<2);checks.push('Real touch tap on arrow over an image jumps once without opening the underlying image');
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop-=180;n.dispatchEvent(new Event('scroll'));});await touchArrow.waitFor();
 const heldBox=await touchArrow.boundingBox();await page.mouse.move(heldBox.x+heldBox.width/2,heldBox.y+heldBox.height/2);await page.mouse.down();
 await page.locator('.conversation').evaluate(n=>{n.scrollTop=n.scrollHeight;n.dispatchEvent(new Event('scroll'));});await page.waitForTimeout(230);
 assert.equal(await touchArrow.count(),1,'Arrow must retain the active pointer even if momentum reaches bottom');
 await page.mouse.up();await page.waitForTimeout(520);assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length),previewsBefore);assert.equal(await page.locator('.jump-to-bottom').count(),0);checks.push('Arrow retains its pressed hit target until click even if scrolling reaches bottom during the press');
 await page.evaluate(()=>{const feed=document.querySelector('.conversation');feed.scrollTop=feed.scrollHeight;});
 await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Recent files',exact:true}).click();
 assert(await page.evaluate(()=>['settings','recent'].every(action=>window.calls.some(c=>c.action===action))));checks.push('Existing native Settings/Recent Files actions retained');
 await page.getByRole('button',{name:'Attach photos or files'}).click();
 const plus=await page.getByRole('button',{name:'Attach photos or files'}).boundingBox(),menu=await page.getByRole('menu').boundingBox();assert(menu.y+menu.height<plus.y&&Math.abs(menu.x-plus.x)<2);
 assert.deepEqual(await page.getByRole('menuitem').allTextContents(),['Photo library','Choose files','Take photo']);
 await page.getByRole('menuitem',{name:'Photo library'}).click();assert(await page.evaluate(()=>window.calls.some(c=>c.action==='photos')));checks.push('Attachment choices anchored above + and call native pickers');
 // Simulate a real scroll gesture: history must load once, preserving a row.
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=250;n.dispatchEvent(new Event('scroll'));});
 await page.waitForTimeout(30);
 await page.locator('.conversation').evaluate(n=>{n.scrollTop=30;n.dispatchEvent(new Event('scroll'));});
 await page.waitForFunction(()=>document.querySelectorAll('article').length===12);await page.waitForTimeout(50);
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='older').length),1);
 assert(await page.locator('.conversation').evaluate(n=>n.scrollTop>200));checks.push('Upward scroll loads six once and preserves prior rows');
 await page.getByRole('button',{name:'Scroll to latest messages'}).waitFor();
 const before=await page.locator('.conversation').evaluate(n=>n.scrollTop);
 await page.getByRole('button',{name:'Scroll to latest messages'}).click();await page.waitForTimeout(120);
 const during=await page.locator('.conversation').evaluate(n=>n.scrollTop);assert(during>before&&await distance()>5);
 const exiting=page.locator('.jump-to-bottom.is-leaving');assert.equal(await exiting.count(),1);
 const exitPaint=await exiting.evaluate(n=>{const s=getComputedStyle(n);return{opacity:Number(s.opacity),animation:s.animationName,pointer:s.pointerEvents};});
 assert(exitPaint.opacity>0&&exitPaint.opacity<1&&exitPaint.animation==='ios-arrow-out'&&exitPaint.pointer==='none');
 await page.waitForTimeout(100);assert.equal(await page.locator('.jump-to-bottom').count(),0);checks.push('Tapped arrow shrinks/fades out before scroll completes and stops receiving taps');
 // A resize while the animation runs must not interrupt/snap it.
 await page.locator('.message-text').first().evaluate(n=>n.style.paddingBottom='90px');
 await page.waitForTimeout(420);assert(await distance()<2);assert(await page.locator('article').last().isVisible());checks.push('Arrow visibly animates and clamps to real bottom during layout changes');
 // Model a compositor that continues moving until the scrolling layer is
 // locked. This checks the stop-before-animation sequence, not real iOS physics.
 await page.locator('.conversation').evaluate(n=>{
   n.dispatchEvent(new Event('touchstart'));n.scrollTop=Math.max(200,n.scrollHeight-n.clientHeight-700);n.dispatchEvent(new Event('scroll'));
   window.coastTicks=0;window.coastStopped=false;
   const coast=()=>{if(getComputedStyle(n).overflowY==='hidden'){window.coastStopped=true;return;}window.coastTicks++;n.scrollTop-=11;n.dispatchEvent(new Event('scroll'));window.coastFrame=requestAnimationFrame(coast);};
   window.coastFrame=requestAnimationFrame(coast);
 });
 await page.waitForFunction(()=>window.coastTicks>=3);await page.getByRole('button',{name:'Scroll to latest messages'}).click();
 assert.equal(await page.locator('.conversation').evaluate(n=>n.style.overflow),'hidden');
 await page.waitForFunction(()=>window.coastStopped);
 const samples=[];for(let i=0;i<8;i++){await page.waitForTimeout(45);samples.push(await page.locator('.conversation').evaluate(n=>({y:n.scrollTop,bottom:n.scrollHeight-n.clientHeight})));}
 for(let i=0;i<samples.length;i++){assert(samples[i].y<=samples[i].bottom+2);if(i)assert(samples[i].y>=samples[i-1].y-2,'Jump must not fight upward momentum');}
 await page.waitForTimeout(180);assert(await distance()<2);assert.equal(await page.locator('.conversation').evaluate(n=>n.style.overflow),'');assert.equal(await page.locator('.conversation').evaluate(n=>n.style.scrollBehavior),'');
 checks.push('Simulated inertia stops before animation; jump is monotonic/bounded and restores scrolling');
 // A history page already in flight must not restore its old reading anchor
 // over the explicit jump when it arrives halfway through that animation.
 await page.evaluate(()=>{window.holdOlder=true;window.__qaState={...window.__qaState,hasOlder:true};window.riilayReceive(window.__qaState);});
 await page.waitForTimeout(50);
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=0;n.dispatchEvent(new Event('scroll'));});
 await page.waitForFunction(()=>!!window.releaseOlder);
 await page.getByRole('button',{name:'Scroll to latest messages'}).evaluate(n=>n.click());await page.waitForTimeout(100);
 await page.evaluate(()=>{window.holdOlder=false;window.releaseOlder();window.releaseOlder=null;});
 await page.waitForFunction(()=>document.querySelectorAll('article').length===18);await page.waitForTimeout(480);assert(await distance()<2);
 checks.push('Pending older-history insertion cannot pull a jump back to its previous anchor');
 // Keep reading while a slow history request is pending. Restore the row at
 // response time, not the one captured when the request started.
 await page.evaluate(()=>{window.holdOlder=true;window.__qaState={...window.__qaState,hasOlder:true};window.riilayReceive(window.__qaState);});await page.waitForTimeout(50);
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=0;n.dispatchEvent(new Event('scroll'));});await page.waitForFunction(()=>!!window.releaseOlder);
 await page.locator('.conversation').evaluate(n=>{n.scrollTop=570;n.dispatchEvent(new Event('scroll'));});await page.waitForTimeout(170);
 const readingAnchor=await page.evaluate(()=>{const edge=document.querySelector('.top-stack').getBoundingClientRect().bottom+10,node=Array.from(document.querySelectorAll('[data-message-id]')).find(n=>n.getBoundingClientRect().bottom>edge);return{id:node.id,y:node.getBoundingClientRect().top};});
 await page.evaluate(()=>{window.holdOlder=false;window.releaseOlder();window.releaseOlder=null;});await page.waitForFunction(()=>document.querySelectorAll('article').length===24);await page.waitForTimeout(80);
 assert(Math.abs((await page.locator(`#${readingAnchor.id}`).boundingBox()).y-readingAnchor.y)<2);checks.push('Slow history response preserves current reading row after user scrolls during request');
 // Late image/row growth above that row should not restart automatic movement.
 const callsBeforeResize=await page.evaluate(()=>window.calls.filter(c=>c.action==='older').length);
 await page.locator('article').first().evaluate(n=>{const placeholder=document.createElement('div');placeholder.style.height='220px';placeholder.dataset.qaDelayedImage='true';n.append(placeholder);});await page.waitForTimeout(180);
 assert(Math.abs((await page.locator(`#${readingAnchor.id}`).boundingBox()).y-readingAnchor.y)<2);
 const settledOffset=await page.locator('.conversation').evaluate(n=>n.scrollTop);await page.waitForTimeout(250);assert(Math.abs(await page.locator('.conversation').evaluate(n=>n.scrollTop)-settledOffset)<1);
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='older').length),callsBeforeResize);checks.push('Late content growth above reading row stays anchored without drift or extra history loads');
 // Real native updates publish loading=true/false separately from the page.
 // Neither loading feedback nor a resize-triggered scroll may recapture a
 // shifted row before its original pixel offset has been restored.
 const stableRow=await page.evaluate(()=>{const edge=document.querySelector('.top-stack').getBoundingClientRect().bottom+10,n=Array.from(document.querySelectorAll('article')).find(n=>n.getBoundingClientRect().bottom>edge);window.historyDrift=[];window.historyWatch=true;window.historyWatchID=n.id;window.historyWatchY=n.getBoundingClientRect().top;const sample=()=>{if(!window.historyWatch)return;const row=document.getElementById(window.historyWatchID);if(row)window.historyDrift.push(Math.abs(row.getBoundingClientRect().top-window.historyWatchY));requestAnimationFrame(sample);};requestAnimationFrame(sample);return{id:n.id,y:n.getBoundingClientRect().top};});
 for(const loading of [true,false,true,false]){await page.evaluate(loading=>{window.__qaState={...window.__qaState,loadingHistory:loading};window.riilayReceive(window.__qaState);},loading);await page.waitForTimeout(35);assert(Math.abs((await page.locator('#'+stableRow.id).boundingBox()).y-stableRow.y)<1);}
 checks.push('Loading indicator appears and disappears without changing feed height or visible message position');
 await page.evaluate(()=>{const first=document.querySelector('article'),extra=document.createElement('div');extra.style.height='340px';first.prepend(extra);document.querySelector('.conversation').dispatchEvent(new Event('scroll'));});await page.waitForTimeout(120);
 assert(Math.abs((await page.locator('#'+stableRow.id).boundingBox()).y-stableRow.y)<1);
 const worstDrift=await page.evaluate(()=>{window.historyWatch=false;return Math.max(0,...window.historyDrift);});assert(worstDrift<1,`History/late-media updates must not flash at another position: ${worstDrift}`);
 checks.push('Late media growth and an early WebKit scroll event preserve the visible row on every rendered frame');

 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=100;n.dispatchEvent(new Event('scroll'));});
 await page.getByRole('button',{name:'Scroll to latest messages'}).click();await page.waitForTimeout(100);
 await page.locator('.conversation').evaluate(n=>n.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true})));
 const interrupted=await page.locator('.conversation').evaluate(n=>n.scrollTop);await page.waitForTimeout(200);
 assert(Math.abs(await page.locator('.conversation').evaluate(n=>n.scrollTop)-interrupted)<2);assert.equal(await page.locator('.conversation').evaluate(n=>n.style.overflow),'');
 await page.getByRole('button',{name:'Scroll to latest messages'}).click();await page.waitForTimeout(500);assert(await distance()<2);checks.push('Fresh user input cancels the jump and unlocks scrolling; arrow remains usable');
 await page.getByRole('textbox',{name:'Message',exact:true}).fill('Testing composer');
 await page.evaluate(()=>window.riilayReceive({...window.__qaState,draft:'Stale text',draftSequence:0}));
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Testing composer');checks.push('Delayed state updates cannot overwrite newer typed text');
 await page.getByRole('textbox',{name:'Message',exact:true}).focus();
 await page.getByRole('button',{name:'Send message',exact:true}).click();
 await page.evaluate(()=>{window.__qaState={...window.__qaState,draft:'',draftSequence:100};window.riilayReceive(window.__qaState);});await page.waitForTimeout(50);
 assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'');
 assert(await page.getByRole('textbox',{name:'Message',exact:true}).evaluate(n=>n===document.activeElement));checks.push('Browser fallback keeps editor focus after Send and after clearing its draft');
 await page.waitForTimeout(450); // Let Send's existing jump animation finish.
 await page.setViewportSize({width:397,height:480});await page.waitForTimeout(150);
 const composer=await page.locator('.composer').boundingBox();assert(composer.y+composer.height<=480&&composer.y>350);assert(await distance()<2);checks.push('Native-host height resize keeps composer and latest message above keyboard');
 await page.setViewportSize({width:397,height:851});await page.waitForTimeout(100);
 await page.screenshot({path:path.join(out,`${engine}-main.png`)});
 await page.evaluate(()=>{window.__qaState={...window.__qaState,dark:true};window.riilayReceive(window.__qaState);});await page.waitForTimeout(100);assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await page.screenshot({path:path.join(out,`${engine}-dark.png`)});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=50;n.dispatchEvent(new Event('scroll'));});await page.getByRole('button',{name:'Scroll to latest messages'}).click();assert(await distance()<2);checks.push('Reduced Motion jumps immediately');
 await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=50;n.dispatchEvent(new Event('scroll'));});
 await page.evaluate(()=>{window.__qaState={...window.__qaState,foreground:false};window.riilayReceive(window.__qaState);});await page.waitForTimeout(30);
 await page.evaluate(()=>{window.__qaState={...window.__qaState,foreground:true};window.riilayReceive(window.__qaState);});await page.waitForTimeout(30);assert(await distance()<2);checks.push('Returning from background opens at latest message');
 // Simulate the physical safe insets sent by the full-window native host.
 // The aurora spans those regions; only header/composer controls move inward.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>{window.__qaState={...window.__qaState,dark:false,viewport:{top:62,bottom:34,left:0,right:0}};window.riilayReceive(window.__qaState);});await page.waitForTimeout(120);
 const topBar=await page.locator('header').boundingBox(),bottomBar=await page.locator('.composer').boundingBox();
 assert.equal(topBar.y,72);assert(Math.abs(bottomBar.y+bottomBar.height-(851-34-4))<1);
 const glassFeed=await page.locator('.conversation').boundingBox();
 assert.deepEqual(glassFeed,{x:0,y:0,width:397,height:851});
 const statusMaterial=await page.locator('.ios-main').evaluate(n=>{const s=getComputedStyle(n,'::after');return{height:parseFloat(s.height),blur:s.backdropFilter};});
 assert.equal(statusMaterial.height,topBar.y+topBar.height+24);assert.equal(statusMaterial.blur,'blur(12px)');checks.push('Feed fills full window; status blur fades gradually through header and 24 points beneath it');
 const glassInsets=await page.locator('.conversation').evaluate(n=>({top:parseFloat(getComputedStyle(n).paddingTop),bottom:parseFloat(getComputedStyle(n).paddingBottom)}));
 assert(glassInsets.top>=topBar.height+16&&glassInsets.bottom>=bottomBar.height+24);checks.push('Feed scrolls behind both floating bars with padding that keeps first/latest messages readable');
 assert.equal(await page.locator('.conversation').evaluate(n=>getComputedStyle(n).borderTopRightRadius),'0px');
 assert.equal(await page.locator('.conversation').evaluate(n=>getComputedStyle(n).borderTopLeftRadius),'0px');
 assert.equal(await page.locator('.web-chat').evaluate(n=>getComputedStyle(n,'::before').display),'none');
 assert(await page.locator('textarea').evaluate(n=>getComputedStyle(n).fontFamily.includes('-apple-system')));
 assert(bottomBar.height>=44&&bottomBar.height<=48,'Single-line composer should be about 46 points high');
 for(const dark of [false,true]){
   await page.evaluate(dark=>{window.__qaState={...window.__qaState,dark};window.riilayReceive(window.__qaState);},dark);await page.waitForTimeout(80);
   const materials=await page.evaluate(()=>['header','.composer','.transfer-message.own-message .message-content','.transfer-message:not(.own-message) .message-content'].map(selector=>{const s=getComputedStyle(document.querySelector(selector));return{fill:s.backgroundColor,blur:s.backdropFilter,edge:s.borderTopColor};}));
   for(const material of materials)assert.deepEqual(material,materials[0]);assert(materials[0].fill.startsWith('rgba('));assert(parseFloat(materials[0].fill.split(',').at(-1))<0.5);
   assert.equal(await page.locator('.message-content').first().evaluate(n=>getComputedStyle(n).borderTopLeftRadius),'24px');
   await page.screenshot({path:path.join(out,`${engine}-glass-messages-${dark?'dark':'light'}.png`)});
 }
 checks.push('Sent/received message cards share bar fill, blur, edge color and rounded glass styling in light/dark');
 await page.evaluate(()=>{window.__qaState={...window.__qaState,dark:false};window.riilayReceive(window.__qaState);});await page.waitForTimeout(80);
 for(const dark of [false,true]){
   await page.evaluate(dark=>{window.__qaState={...window.__qaState,dark,reduceTransparency:true};window.riilayReceive(window.__qaState);},dark);await page.waitForTimeout(300);
   assert.equal(await page.locator('html').getAttribute('data-reduce-transparency'),'true');
   for(const selector of ['header','.composer','.transfer-message:not(.own-message) .message-content','.transfer-message.own-message .message-content']){
     const material=await page.locator(selector).first().evaluate(n=>{const s=getComputedStyle(n);return{color:s.backgroundColor,blur:s.backdropFilter};});
     assert(material.color.startsWith('rgb(')&&material.blur==='none',JSON.stringify(material));
   }
 }
 await page.evaluate(()=>{window.__qaState={...window.__qaState,dark:false,reduceTransparency:false};window.riilayReceive(window.__qaState);});await page.waitForTimeout(300);
 assert.equal(await page.locator('html').getAttribute('data-reduce-transparency'),'false');checks.push('Native Reduce Transparency state makes web message surfaces/fallback bars opaque in light/dark and restores transparency when off');
 checks.push('iOS system font, compact 46-point composer and matching translucent bars in light/dark; feed has no curved frame or shadow strip');
 assert.deepEqual(await page.locator('.aurora').evaluate(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};}),{x:0,y:0,width:397,height:851});
 const screen=await page.screenshot({path:path.join(out,`${engine}-safe-areas.png`)});
 const {data,info}=await sharp(screen).removeAlpha().raw().toBuffer({resolveWithObject:true});
 for(const y of [62,851-34])for(let c=0;c<3;c++){const a=data[((y-1)*info.width+1)*info.channels+c],b=data[(y*info.width+1)*info.channels+c];assert(Math.abs(a-b)<=3,'Background must not have a seam at native safe-area boundaries');}
 checks.push('Full-window background is continuous and both feed edges stay square without clipping the scrollbar');
 const edgeCard=page.locator('.message-content:has(.photo-attachment)').first();
 const edgeID=await edgeCard.evaluate(n=>n.closest('article').id);
 await edgeCard.evaluate(n=>{const feed=document.querySelector('.conversation');feed.dispatchEvent(new Event('touchstart'));feed.scrollTop+=n.getBoundingClientRect().top-(innerHeight-80);});await page.waitForTimeout(30);
 let edge=await edgeCard.boundingBox();
 assert(edge.y<851&&edge.y+edge.height>851);
 assert.equal(await page.evaluate(x=>document.elementFromPoint(x,849)?.closest('article')?.id,edge.x+edge.width/2),edgeID);checks.push('Messages continue below the typing bar through the home-indicator area without a horizontal cutoff');
 await edgeCard.evaluate(n=>{const feed=document.querySelector('.conversation');feed.scrollTop+=n.getBoundingClientRect().top+20;});await page.waitForTimeout(30);
 edge=await edgeCard.boundingBox();assert(edge.y<0&&edge.y+edge.height>62);
 assert.equal(await page.evaluate(x=>document.elementFromPoint(x,2)?.closest('article')?.id,edge.x+edge.width/2),edgeID);
 await page.screenshot({path:path.join(out,`${engine}-status-edge.png`)});checks.push('Messages continue behind the full status region; its blur overlay does not intercept touches');
 await page.evaluate(()=>window.riilayScrollToLatest());await page.waitForTimeout(40);
 await page.setViewportSize({width:397,height:480});
 await page.evaluate(()=>{window.__qaState={...window.__qaState,viewport:{top:62,bottom:0,left:0,right:0}};window.riilayReceive(window.__qaState);});await page.waitForTimeout(100);
 const keyboardBar=await page.locator('.composer').boundingBox();assert(Math.abs(keyboardBar.y+keyboardBar.height-476)<1);assert(await distance()<2);
 checks.push('Keyboard resize removes home-indicator inset and keeps composer four points above keyboard');
 await page.setViewportSize({width:851,height:397});
 await page.evaluate(()=>{window.__qaState={...window.__qaState,viewport:{top:0,bottom:21,left:59,right:59}};window.riilayReceive(window.__qaState);});await page.waitForTimeout(100);
 const landscape=await page.locator('header').boundingBox();assert.equal(landscape.x,69);assert(Math.abs(landscape.x+landscape.width-(851-69))<1);checks.push('Landscape controls clear both cutout edges');
 assert.deepEqual(await page.locator('.conversation').boundingBox(),{x:0,y:0,width:851,height:397});
 // The arrow belongs to the composer, including when native input and staged
 // attachments change its height. Test actual hit visibility, not just styles.
 for(const scenario of [
   {name:'portrait safe area',width:397,height:851,bottom:34,left:0,input:36,staged:[]},
   {name:'keyboard',width:397,height:480,bottom:0,left:0,input:36,staged:[]},
   {name:'multiline and attachments',width:397,height:480,bottom:0,left:0,input:90,staged:[{id:'staged_arrow',name:'Ready to send.pdf',size:2048,mimeType:'application/pdf'}]},
   {name:'landscape safe area',width:851,height:397,bottom:21,left:59,input:36,staged:[]}
 ]){
   await page.setViewportSize({width:scenario.width,height:scenario.height});
   await page.evaluate(s=>{window.__qaState={...window.__qaState,nativeInputs:true,nativeBars:true,nativeMenus:true,composerHeight:s.input,staged:s.staged,viewport:{top:s.width<500?62:0,bottom:s.bottom,left:s.left,right:s.left}};window.riilayReceive(window.__qaState);},scenario);
   await page.waitForTimeout(100);
   await page.locator('.conversation').evaluate(n=>{n.dispatchEvent(new Event('touchstart'));n.scrollTop=100;n.dispatchEvent(new Event('scroll'));});
   const jump=page.locator('.jump-to-bottom');await jump.waitFor();
   const arrow=await jump.boundingBox(),bar=await page.locator('.composer-area').boundingBox();
   assert(Math.abs(bar.y-(arrow.y+arrow.height)-14)<1,scenario.name);
   assert(arrow.x>=scenario.left&&arrow.x+arrow.width<=scenario.width-scenario.left,scenario.name);
   const nativeJump=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout'&&c.jumpVisible).at(-1));
   assert(nativeJump?.jump,scenario.name+' native arrow geometry is supplied');
   assert(Math.abs(nativeJump.jump.y+nativeJump.jump.height-(bar.y-14))<1);
   assert.equal(await jump.getAttribute('aria-hidden'),'true');
   assert.equal(await jump.evaluate(n=>getComputedStyle(n).opacity),'0');
   assert.equal(await jump.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
   assert(!(nativeJump.videoOcclusions||[]).some(r=>Math.abs(r.x-nativeJump.jump.x)<1&&Math.abs(r.y-nativeJump.jump.y)<1), 'The native arrow is not cut out of the video');
 }
 await page.evaluate(()=>window.riilayScrollToLatest());await page.waitForTimeout(40);assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1).jumpVisible),false);await page.waitForTimeout(460);assert(await distance()<2);
 checks.push('Native jump requests dismiss the arrow during the scroll animation without reappearing');
 checks.push('Native arrow geometry stays 14 points above composer in portrait, keyboard, multiline/attachment and landscape; hidden web arrow creates no video cutout');
 // Verify the packaged classic script and relative font/brand resources work
 // directly from disk, the same restricted local loading model as WKWebView.
 const local=await context.newPage();local.on('pageerror',e=>errors.push('file: '+e.message));
 await local.goto(pathToFileURL(path.join(root,'index.html')).href);await local.waitForFunction(()=>!!window.riilayReceive);await local.evaluate(value=>{window.__qaState=value;window.riilayReceive(value);},state);await local.evaluate(()=>document.fonts.ready);
 assert(await local.locator('.riilay-wordmark-light').first().evaluate(n=>n.complete&&n.naturalWidth>0));
 assert(await local.locator('textarea').evaluate(n=>getComputedStyle(n).fontFamily.includes('-apple-system')));checks.push('Packaged UI, system font and logo load from file:// without module/CORS workarounds');
 await local.getByRole('button',{name:'Search transfers',exact:true}).click();
 await local.getByRole('textbox',{name:'Search text or filenames'}).fill('NoSuchTransfer');
 assert.equal(await local.locator('article').count(),0);assert.equal(await local.getByRole('button',{name:/Load 6 older messages/}).count(),0);
 assert.equal(await local.evaluate(()=>window.calls.filter(c=>c.action==='older').length),0);
 await local.locator('.conversation').evaluate(n=>{
   const touch=(name,y)=>{const e=new Event(name);Object.defineProperty(e,'touches',{value:[{clientY:y}]});n.dispatchEvent(e);};
   touch('touchstart',200);touch('touchmove',230);touch('touchmove',250);
 });
 await local.waitForFunction(()=>window.__qaState.messages.length===12);
 assert.equal(await local.evaluate(()=>window.calls.filter(c=>c.action==='older').length),1);checks.push('Pulling toward older results loads one page even when search has no scrollable matches');
 assert.deepEqual(errors,[]);await writeFile(path.join(out,`${engine}-checks.json`),JSON.stringify({checks,errors},null,2));console.log(checks.map(x=>'PASS '+x).join('\n'));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
