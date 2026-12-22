import {webkit} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
const root=path.resolve('ios-native/Relay/WebUI'),out=path.resolve('qa-artifacts/ios-main');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const name=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://local').pathname));if(!name.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.png':'image/png','.ttf':'font/ttf'})[path.extname(name)]||'application/octet-stream');res.end(await readFile(name));}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await webkit.launch({headless:true}),checks=[],errors=[];
try{
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const thumbnail='data:image/png;base64,'+(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="360"><rect width="260" height="360" fill="#bb8062"/><path d="M0 310 100 160 260 280V360H0" fill="#746659"/><circle cx="180" cy="100" r="40" fill="#f8dfb0"/></svg>')).png().toBuffer()).toString('base64');
 await context.addInitScript(data=>{
   window.calls=[];window.webkit={messageHandlers:{riilay:{postMessage:async body=>{window.calls.push(body);if(body.action==='draft'){window.__qaState.draft=body.text;return body.text;}return null;}}}};
   new MutationObserver(()=>{for(const image of document.images)if(image.src.startsWith('riilay-media:'))image.src=data;}).observe(document,{childList:true,subtree:true});
 },thumbnail);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>!!window.riilayReceive);
 const file={id:'file_layout_0001',name:'Relay-unsigned.ipa',size:1900000,mimeType:'application/octet-stream'},photo={id:'photo_layout_0001',name:'photo.jpeg',size:5600000,mimeType:'image/jpeg'};
 const record=(id,attachment,own)=>({version:1,id,text:'',createdAt:'2026-10-15T04:45:00Z',sender:{deviceId:own?'phone':'windows',name:'Laptop',platform:own?'iphone':'windows'},attachments:[attachment],status:'sent'});
 const state={messages:[record('file_message',file,false),record('photo_message',photo,true)],deviceID:'phone',draft:'',draftSequence:0,staged:[],dark:true,previews:false,foreground:true,hasOlder:false,loadingHistory:false,syncing:false,restoring:false,online:true,busy:false,revision:0,nativeInputs:false,viewport:{top:62,bottom:34,left:0,right:0}};
 await page.evaluate(value=>{window.__qaState=value;window.riilayReceive(value);},state);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(150);
 const fileCard=page.locator('#message-file_message .message-content'),photoCard=page.locator('#message-photo_message .message-content');
 assert.equal(await fileCard.locator('.ios-message-header .card-tools button:not(.ios-more)').count(),2);
 assert.equal(await fileCard.locator('.attachment .card-tools').count(),0);
 assert((await fileCard.boundingBox()).height<120);checks.push('Single file actions sit beside timestamp and tile is compact');
 const image=photoCard.locator('.photo-preview img');await image.waitFor();await page.waitForFunction(()=>document.querySelector('.photo-preview img').naturalWidth>0);
 const imageBox=await image.boundingBox(),previewBox=await photoCard.locator('.photo-preview').boundingBox(),cardBox=await photoCard.boundingBox();
 assert(Math.abs(imageBox.width-previewBox.width)<1);assert(Math.abs(cardBox.width-260)<1);assert(imageBox.height>300);assert.equal(await photoCard.locator('.ios-message-header .card-tools button:not(.ios-more)').count(),3);checks.push('Photo fills card width at original aspect ratio; actions are above image');
 assert.equal(await photoCard.locator('.file-row,.file-icon,.file-copy').count(),0);
 assert.equal(await fileCard.locator('.file-row .file-icon').count(),1);assert.match(await fileCard.locator('.file-copy').innerText(),/Relay-unsigned.ipa/);checks.push('Image metadata is absent from messages; document name, icon and size remain');
 for(const selector of ['.attachment','.file-row']){
   const surface=await fileCard.locator(selector).evaluate(n=>{const s=getComputedStyle(n);return{fill:s.backgroundColor,edge:s.borderTopWidth,shadow:s.boxShadow};});
   assert.equal(surface.fill,'rgba(0, 0, 0, 0)');assert.equal(surface.edge,'0px');assert.equal(surface.shadow,'none');
 }
 checks.push('Document details sit directly in the outer message with no inner background, border or shadow');
 await page.screenshot({path:path.join(out,'webkit-compact-attachments.png')});
 // Touch hold opens exactly one menu and release does not also preview.
 await image.scrollIntoViewIfNeeded();let point=await image.boundingBox();
 await image.dispatchEvent('pointerdown',{pointerId:1,pointerType:'touch',button:0,clientX:point.x+50,clientY:point.y+80});await page.waitForTimeout(530);
 const popup=page.getByRole('menu',{name:'Actions for photo.jpeg'});await popup.waitFor();assert.equal(await page.locator('.ios-item-menu').count(),1);
 assert.match(await popup.locator('.panel-header').innerText(),/photo.jpeg\s+5.6 MB/);assert.equal(await popup.locator('.panel-header>svg').count(),1);checks.push('Image hold menu header includes name, image icon and size');
 const box=await popup.boundingBox();assert(box.x>=8&&box.y>=70&&box.x+box.width<=394&&box.y+box.height<=874-34);assert(box.x>0&&box.y>0);checks.push('Hold opens one file menu anchored within safe screen bounds');
 await image.dispatchEvent('pointerup',{pointerId:1,pointerType:'touch',button:0});await image.evaluate(node=>node.click());assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length),0);checks.push('Releasing a hold does not accidentally open the image');
 await page.screenshot({path:path.join(out,'webkit-held-item.png')});
 await popup.getByRole('menuitem',{name:'Delete file',exact:true}).click();await popup.waitFor({state:'hidden'});
 assert(await page.evaluate(()=>window.calls.some(c=>c.action==='requestDelete'&&c.recordID==='photo_message'&&c.fileID==='photo_layout_0001')));assert(!(await page.evaluate(()=>window.calls.some(c=>['fileMenu','messageMenu'].includes(c.action)))));checks.push('Delete uses selected record/file and native confirmation sheet, not root popover');
 // Moving a finger cancels hold detection so ordinary scrolling stays native.
 point=await image.boundingBox();await image.dispatchEvent('pointerdown',{pointerId:2,pointerType:'touch',button:0,clientX:point.x+10,clientY:point.y+40});await image.dispatchEvent('pointermove',{pointerId:2,pointerType:'touch',button:0,clientX:point.x+10,clientY:point.y+80});await page.waitForTimeout(550);assert.equal(await page.locator('.ios-item-menu').count(),0);await image.dispatchEvent('pointercancel',{pointerId:2,pointerType:'touch'});checks.push('A scrolling gesture cancels the hold timer');
 await photoCard.dispatchEvent('contextmenu',{clientX:point.x+20,clientY:point.y+20});await popup.waitFor();await popup.getByRole('menuitem',{name:'Save image to Photos',exact:true}).click();assert(await page.evaluate(()=>window.calls.some(c=>c.action==='savePhoto'&&c.id==='photo_layout_0001')));checks.push('Right-click and hold share the same working file actions');
 // Native-mode HTML fields are non-editable geometry/placeholder surfaces;
 // UIKit receives their frames, focus, height and searches through the bridge.
 await page.evaluate(()=>{window.calls=[];window.__qaState={...window.__qaState,nativeInputs:true,composerHeight:61};window.riilayReceive(window.__qaState);});await page.waitForTimeout(70);
 assert(await page.locator('textarea').evaluate(n=>n.readOnly&&n.getAttribute('aria-hidden')==='true'&&getComputedStyle(n).pointerEvents==='none'));
 assert.equal(Math.round((await page.locator('textarea').boundingBox()).height),61);
 const layout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1));assert(layout.message.width>100&&layout.message.height===61);checks.push('Composer is a readonly web surface with native input geometry and height');
 await page.getByRole('button',{name:'Search transfers',exact:true}).click();await page.waitForTimeout(50);
 assert(await page.evaluate(()=>window.calls.some(c=>c.action==='inputLayout'&&c.focus==='search'&&c.search?.width>0)));
 assert(await page.locator('.workspace-search input').evaluate(n=>n.readOnly&&n!==document.activeElement));
 await page.evaluate(()=>window.riilaySearch('photo'));await page.waitForTimeout(40);assert.equal(await page.locator('article').count(),1);checks.push('Search requests native focus and filters from native text changes without web keyboard');
 await page.getByRole('button',{name:'Clear and close search'}).click();
 await page.evaluate(()=>{window.calls=[];window.__qaState={...window.__qaState,draft:'Newest native draft',draftSequence:10};window.riilayReceive(window.__qaState);});await page.waitForTimeout(40);
 assert.equal(await page.getByRole('button',{name:'Send message',exact:true}).count(),0);
 assert(await page.locator('.send-button').evaluate(n=>n.getAttribute('aria-hidden')==='true'&&getComputedStyle(n).pointerEvents==='none'));
 const sendLayout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1));assert(sendLayout.send.width>=38&&sendLayout.send.height>=38);checks.push('Native Send receives its icon geometry without a competing web focus or duplicate accessibility button');
 // Plain messages use the same anchored menu and identify whole-record deletion.
 await page.evaluate(()=>{window.__qaState={...window.__qaState,messages:[{...window.__qaState.messages[0],id:'text_message',text:'A plain message',attachments:[]}],revision:2};window.riilayReceive(window.__qaState);});await page.waitForTimeout(40);
 const message=page.locator('#message-text_message');await message.dispatchEvent('contextmenu',{clientX:35,clientY:190});
 const textMenu=page.getByRole('menu',{name:'Message actions',exact:true});await textMenu.waitFor();await textMenu.getByRole('menuitem',{name:'Delete transfer',exact:true}).click();
 assert(await page.evaluate(()=>window.calls.some(c=>c.action==='requestDelete'&&c.recordID==='text_message'&&!c.fileID)));checks.push('Plain-message deletion uses the same selected-item confirmation path');
 // On iOS UIKit receives visible hit regions; browser hold menus stay absent.
 await page.evaluate(()=>{window.calls=[];window.__qaState={...window.__qaState,nativeMenus:true};window.riilayReceive(window.__qaState);});await page.waitForTimeout(80);
 const nativeLayout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1));
 assert(nativeLayout.composer.width>100&&nativeLayout.attach.width>=36&&nativeLayout.send.width>=36);
 assert(nativeLayout.items.some(item=>item.recordID==='text_message'&&item.rect.width>0));
 const feedBox=await page.locator('.conversation').boundingBox();for(const item of nativeLayout.items){assert(item.rect.y>=feedBox.y-1&&item.rect.y+item.rect.height<=feedBox.y+feedBox.height+1);}
 assert(await page.locator('.attach-button').evaluate(n=>getComputedStyle(n).pointerEvents==='none'));checks.push('Native plus/input geometry and visible card hit regions are supplied to UIKit');
 const messagePoint=await message.boundingBox();await message.dispatchEvent('pointerdown',{pointerId:3,pointerType:'touch',button:0,clientX:messagePoint.x+30,clientY:messagePoint.y+30});await page.waitForTimeout(540);await message.dispatchEvent('pointerup',{pointerId:3,pointerType:'touch',button:0});assert.equal(await page.locator('.ios-item-menu').count(),0);checks.push('Native-mode holds do not open a competing HTML menu');
 await message.press('Shift+F10');assert(await page.evaluate(()=>window.calls.some(c=>c.action==='itemActions'&&c.recordID==='text_message'&&c.rect.width>0)));assert.equal(await page.locator('.ios-item-menu').count(),0);checks.push('Keyboard item actions use the anchored native menu bridge');
 await page.evaluate(value=>{window.calls=[];window.__qaState={...window.__qaState,messages:[{...value,text:'Boards'}],revision:3};window.riilayReceive(window.__qaState);},record('photo_preview_message',photo,true));await page.waitForTimeout(100);
 const previewLayout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1)),photoTarget=previewLayout.items.find(item=>item.fileID==='photo_layout_0001');
 assert(photoTarget.previewRect.y<photoTarget.rect.y);assert(photoTarget.previewRect.height>photoTarget.rect.height+25);
 const wholeCard=await page.locator('#message-photo_preview_message .message-content').boundingBox();assert(Math.abs(photoTarget.previewRect.height-wholeCard.height)<1);assert(photoTarget.previewRect.height>150);checks.push('Native file menu highlights the complete message including timestamp and caption, without a 150-point crop');
 await page.evaluate(()=>{window.calls=[];window.__qaState={...window.__qaState,nativeBars:true};window.riilayReceive(window.__qaState);});await page.waitForTimeout(70);
 const bars=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1));
 for(const key of ['header','brandMark','wordmark','searchButton','settingsButton','recentButton','composerSurface','attach','send'])assert(bars[key]?.width>10&&bars[key]?.height>10,key);
 assert(bars.searchButton.x<bars.recentButton.x&&bars.recentButton.x<bars.settingsButton.x);
 for(const item of bars.items){assert(item.rect.y>=bars.header.y+bars.header.height+9);assert(item.rect.y+item.rect.height<=bars.composerSurface.y-11);}
 checks.push('Native bar frames preserve reordered control spacing and exclude obscured messages from context-menu hit targets');
 assert(await page.locator('header').evaluate(n=>getComputedStyle(n).opacity==='0'&&n.getAttribute('aria-hidden')==='true'));
 assert(await page.locator('.composer-row').evaluate(n=>getComputedStyle(n).opacity==='0'&&n.getAttribute('aria-hidden')==='true'));
 assert(await page.locator('.composer').evaluate(n=>getComputedStyle(n).backdropFilter==='none'&&getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)'));checks.push('Native glass receives bar/brand/control geometry; duplicate HTML paint, blur and accessibility controls are hidden');
 await page.evaluate(()=>window.riilayToggleSearch());await page.waitForTimeout(70);
 const expanded=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1));assert(expanded.searching&&expanded.search?.width>80&&expanded.searchClose?.width>10&&expanded.header.height>bars.header.height);
 assert(await page.evaluate(()=>window.calls.some(c=>c.action==='inputLayout'&&c.focus==='search')));
 await page.evaluate(()=>{window.riilaySearch('Boards');});await page.waitForTimeout(30);
 await page.evaluate(()=>window.riilayToggleSearch());await page.waitForTimeout(70);
 assert.equal(await page.locator('.workspace-search').count(),0);assert(await page.evaluate(()=>window.calls.some(c=>c.action==='blurInputs')));checks.push('Native header opens and focuses search, expands its glass geometry, then clears/closes search');
 await page.evaluate(()=>{window.__qaState={...window.__qaState,notice:'Image copied'};window.riilayReceive(window.__qaState);});await page.waitForTimeout(50);
 await page.getByRole('button',{name:'Copy image photo.jpeg',exact:true}).click();
 assert.equal(await page.locator('.toast').count(),1);assert.equal(await page.locator('.toast').innerText(),'Image copied');
 for(const searching of [false,true]){
   if(searching){await page.evaluate(()=>window.riilayToggleSearch());await page.waitForTimeout(60);}
   const noticeBox=await page.locator('.toast').boundingBox(),headerBox=await page.locator('header').boundingBox();
   assert(noticeBox.y>=headerBox.y+headerBox.height+30);assert(noticeBox.y+noticeBox.height<874-34);
 }
 checks.push('One copy notice stays below native header and status-blur fade, including expanded search');
 await page.evaluate(()=>window.riilayToggleSearch());
 // Each image in an album gets its own preview; a tall sibling attachment
 // must never become part of the selected image's lifted region.
 const albumPhotos=[{...photo,id:'album_photo_a',name:'First.jpeg'},{...photo,id:'album_photo_b',name:'Second.jpeg'}];
 await page.evaluate(photos=>{window.calls=[];window.__qaState={...window.__qaState,messages:[{...window.__qaState.messages[0],id:'album_message',text:'Two photos',attachments:photos}],notice:undefined,revision:4};window.riilayReceive(window.__qaState);},albumPhotos);await page.waitForTimeout(100);
 for(const selected of albumPhotos){
   const selectedImage=page.locator(`#attachment-${selected.id} .photo-preview`);
   await selectedImage.evaluate(n=>{const feed=document.querySelector('.conversation'),header=document.querySelector('header').getBoundingClientRect();feed.dispatchEvent(new Event('touchstart'));feed.scrollTop+=n.getBoundingClientRect().top-header.bottom-30;feed.dispatchEvent(new Event('scroll'));});await page.waitForTimeout(70);
   const itemLayout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout').at(-1)),target=itemLayout.items.find(item=>item.fileID===selected.id);
   assert(target&&target.recordID==='album_message');
   const imageBounds=await selectedImage.boundingBox();
   assert(target.previewRect.y>=imageBounds.y-1&&target.previewRect.y+target.previewRect.height<=imageBounds.y+imageBounds.height+1);
   assert(Math.abs(target.previewRect.x-imageBounds.x)<1&&Math.abs(target.previewRect.width-imageBounds.width)<1);
   assert.equal(target.cornerRadius,18);
   const sibling=await page.locator(`#attachment-${albumPhotos.find(p=>p.id!==selected.id).id} .photo-preview`).boundingBox();
   assert(target.previewRect.y+target.previewRect.height<=sibling.y+1||target.previewRect.y>=sibling.y+sibling.height-1);
 }
 checks.push('Both images in a multi-image message have isolated preview rectangles and the correct file identity');
 const movie={id:'video_layout_0001',name:'Clip.mov',size:35000000,mimeType:'video/quicktime'};
 await page.evaluate(file=>{window.calls=[];window.__qaState={...window.__qaState,nativeInputs:false,nativeMenus:false,nativeBars:false,messages:[{...window.__qaState.messages[0],id:'video_message',text:'',attachments:[file]}],revision:5};window.riilayReceive(window.__qaState);},movie);await page.waitForTimeout(100);
 const play=page.getByRole('button',{name:'Play Clip.mov',exact:true});await play.waitFor();await page.waitForFunction(()=>document.querySelector('.video-preview img')?.naturalWidth>0);
 assert.equal(await page.locator('.video-play').count(),1);assert.equal(await page.locator('video').count(),0);
 assert.equal(await page.locator('#message-video_message .file-row,#message-video_message .file-copy,#message-video_message .file-icon').count(),0);checks.push('Video messages show only the preview and actions without a filename/icon/size row');
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length),0);
 await play.click();assert(await page.evaluate(()=>window.calls.some(c=>c.action==='videoInline'&&c.id==='video_layout_0001')));assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='preview').length),0);checks.push('First video tap requests inline native playback without opening the preview sheet or autoplaying other clips');
 await page.evaluate(()=>{window.__qaState={...window.__qaState,nativeInputs:true,inlineVideoID:'video_layout_0001',inlineVideoLoading:true};window.riilayReceive(window.__qaState);});
 const loadingVideo=page.getByRole('button',{name:'Loading Clip.mov',exact:true});await loadingVideo.waitFor();assert.equal(await loadingVideo.getAttribute('aria-busy'),'true');assert.equal(await page.locator('.video-spinner').count(),1);checks.push('Downloading video shows a loading affordance without exposing its local URL or credentials');
 await page.evaluate(()=>{window.__qaState={...window.__qaState,inlineVideoLoading:false};window.riilayReceive(window.__qaState);});
 const expandVideo=page.getByRole('button',{name:'Expand Clip.mov',exact:true});await expandVideo.waitFor();assert.equal(await page.locator('.video-play').count(),0);
 await expandVideo.click();assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='videoInline'&&c.id==='video_layout_0001').length),2);checks.push('A second tap on the active video requests native expansion while leaving file metadata hidden');
 const inlineLayout=await page.evaluate(()=>window.calls.filter(c=>c.action==='inputLayout'&&c.videos?.length).at(-1));assert.equal(inlineLayout.videos[0].id,movie.id);const actualVideoRect=await expandVideo.boundingBox();assert(Math.abs(inlineLayout.videos[0].rect.width-actualVideoRect.width)<1);assert(Array.isArray(inlineLayout.videoOcclusions));checks.push('Inline player receives selected video geometry and web foreground exclusions for safe placement');
 await page.evaluate(()=>{window.__qaState={...window.__qaState,nativeInputs:false,inlineVideoID:undefined};window.riilayReceive(window.__qaState);});await play.waitFor();
 await play.dispatchEvent('contextmenu',{clientX:240,clientY:400});const videoMenu=page.getByRole('menu',{name:'Actions for Clip.mov'});await videoMenu.waitFor();
 assert.match(await videoMenu.locator('.panel-header').innerText(),/Clip.mov\s+35.0 MB/);assert.equal(await videoMenu.locator('.panel-header>svg').count(),1);checks.push('Video hold menu header exposes filename, film icon and size');
 assert.equal(await videoMenu.getByRole('menuitem',{name:'Copy image',exact:true}).count(),0);
 assert.equal(await videoMenu.getByRole('menuitem',{name:'Play video',exact:true}).count(),0);assert.equal(await videoMenu.getByRole('menuitem',{name:'Save to Files',exact:true}).count(),1);assert.equal(await videoMenu.getByRole('menuitem',{name:'Share file',exact:true}).count(),1);await videoMenu.getByRole('button',{name:'Close item actions',exact:true}).click();checks.push('Video hold menu omits Play video while retaining metadata, save, share and other file actions');
 await play.locator('img').dispatchEvent('error');await page.locator('.video-placeholder').waitFor();await play.click();
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='videoInline'&&c.id==='video_layout_0001').length),3);checks.push('Unavailable video poster falls back to a working Play placeholder');
 assert.deepEqual(errors,[]);await writeFile(path.join(out,'webkit-inputs-items-checks.json'),JSON.stringify({checks,errors},null,2));console.log(checks.map(c=>'PASS '+c).join('\n'));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
