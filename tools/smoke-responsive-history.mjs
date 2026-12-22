import { _electron as electron } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const profile=path.resolve('qa-artifacts','responsive-'+randomUUID());
await mkdir(profile,{recursive:true});
let app;
try {
  app=await electron.launch({args:[path.resolve('.')],env:{...process.env,RELAY_QA_DIR:profile}});
  const page=await app.firstWindow();
  await page.getByRole('button',{name:'Try the local sandbox'}).click();
  const state=await page.evaluate(()=>window.relay.state());
  state.messages=Array.from({length:75},(_,index)=>({id:'history-'+index,text:'History message '+index,createdAt:new Date(Date.UTC(2026,9,13,12,index)).toISOString(),sender:{deviceId:'other-device',name:'iPhone',platform:'iphone'},target:'all',attachments:[],status:'local'}));
  await app.evaluate(({BrowserWindow},state)=>BrowserWindow.getAllWindows()[0].webContents.send('relay:changed',state),state);
  await page.waitForFunction(()=>document.querySelectorAll('.message').length===20);
  await page.waitForFunction(()=>{const feed=document.querySelector('.message-feed');return feed.scrollHeight-feed.clientHeight-feed.scrollTop<3;});
  assert.equal(await page.locator('.message').first().innerText().then(text=>text.includes('History message 55')),true);
  assert.equal(await page.getByText('History message 74',{exact:true}).isVisible(),true);
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.message').count(),20);

  await page.locator('.message-feed').evaluate(feed=>{feed.scrollTop=0;});
  await page.waitForFunction(()=>document.querySelectorAll('.message').length===40);
  const anchor=await page.getByText('History message 55',{exact:true}).boundingBox();
  const feedBox=await page.locator('.message-feed').boundingBox();
  assert.ok(anchor.y>=feedBox.y && anchor.y<feedBox.y+100,'prepending keeps the previous first message in place');
  await page.locator('.message-feed').evaluate(feed=>{feed.scrollTop=0;});
  await page.waitForFunction(()=>document.querySelectorAll('.message').length===60);
  await page.locator('.message-feed').evaluate(feed=>{feed.scrollTop=0;});
  await page.waitForFunction(()=>document.querySelectorAll('.message').length===75);
  await page.getByRole('button',{name:'Jump to latest messages'}).click();
  await page.waitForFunction(()=>{const feed=document.querySelector('.message-feed');return feed.scrollHeight-feed.clientHeight-feed.scrollTop<3;});

  for(const width of [390,320,800,1400]) {
    await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setSize(width,844),width);
    await page.waitForFunction(width=>innerWidth===width,width);
    assert.equal(await page.locator('.workspace-nav').count(),width>=900?1:0);
    assert.equal(await page.locator('.compact-header').count(),width<900?1:0);
    assert.equal(await page.getByRole('complementary',{name:'Recent files'}).isVisible(),width>=1280);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
    for(const name of ['Search transfers','Refresh transfers','Settings']) {
      const box=await page.getByRole('button',{name,exact:true}).boundingBox();
      assert.ok(box.x>=0 && box.x+box.width<=width,`${name} fits at ${width}px`);
    }
    if(width===390)await page.screenshot({path:path.resolve('qa-artifacts','relay-phone-layout.png')});
    if(width===320){
      await page.getByRole('button',{name:'Settings',exact:true}).click();
      const settings=await page.getByRole('dialog',{name:'riilay settings'}).boundingBox();
      assert.ok(settings.x>=0 && settings.x+settings.width<=320,'Settings fits at minimum width');
      await page.getByRole('radio',{name:'Dark',exact:true}).click();
      await page.getByRole('radio',{name:'Light',exact:true}).click();
      await page.getByRole('button',{name:'Close settings'}).click();
    }
  }
  assert.equal(await page.getByRole('button',{name:'Change theme'}).count(),0);
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:'Dark',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.getByRole('button',{name:'Close settings'}).click();
  await page.getByRole('button',{name:'Search transfers',exact:true}).click();
  await page.getByRole('textbox',{name:'Search transfers'}).fill('History message 0');
  await page.getByText('History message 0',{exact:true}).waitFor();
  const encrypted=await app.evaluate(({safeStorage},messages)=>Array.from(safeStorage.encryptString(JSON.stringify(messages))),state.messages);
  await writeFile(path.join(profile,'local-messages.bin'),Buffer.from(encrypted));
  await app.close();
  app=await electron.launch({args:[path.resolve('.')],env:{...process.env,RELAY_QA_DIR:profile}});
  const reopened=await app.firstWindow();
  await reopened.getByRole('button',{name:'Try the local sandbox'}).click();
  await reopened.waitForFunction(()=>document.querySelectorAll('.message').length===20);
  await reopened.waitForFunction(()=>{const feed=document.querySelector('.message-feed');return feed.scrollHeight-feed.clientHeight-feed.scrollTop<3;});
  assert.equal(await reopened.getByText('History message 74',{exact:true}).isVisible(),true);
  assert.equal(await reopened.locator('html').getAttribute('data-theme'),'dark');
  console.log('Passed: latest 20 messages at startup, history loads only on upward scroll, scroll anchor preserved, full-history search, phone/tablet/desktop layouts, and appearance in Settings.');
} finally {if(app)await app.close();}
