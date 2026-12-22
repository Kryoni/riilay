import assert from 'node:assert/strict';
export async function checkSmoothJump(page,feedSelector,cardSelector){
  const feed=page.locator(feedSelector),card=page.locator(cardSelector).first();
  await card.evaluate(node=>{node.style.paddingBottom='18000px';});
  await feed.evaluate(node=>{node.scrollTop=node.scrollHeight;});
  await page.getByRole('button',{name:'Jump to latest messages',exact:true}).waitFor({state:'hidden'});
  await feed.evaluate(node=>{node.scrollTop=0;});
  const arrow=page.getByRole('button',{name:'Jump to latest messages',exact:true});await arrow.waitFor();
  assert.equal(await arrow.evaluate(node=>{node.click();return document.querySelector('.message-feed,.conversation').style.overflow;}),'hidden');
  await page.waitForFunction(selector=>{const node=document.querySelector(selector);return node.scrollTop>0&&node.scrollHeight-node.clientHeight-node.scrollTop>1000;},feedSelector);
  await card.evaluate(node=>{node.style.paddingBottom='20000px';});
  await page.waitForFunction(selector=>{const node=document.querySelector(selector);return node.scrollHeight-node.clientHeight-node.scrollTop<3;},feedSelector,{timeout:3500});
  await page.waitForFunction(selector=>document.querySelector(selector).style.scrollBehavior==='',feedSelector);
  assert.equal(await feed.evaluate(node=>node.style.overflow),'');
  await feed.evaluate(node=>{node.scrollTop=0;});await arrow.waitFor();await arrow.click();
  await page.waitForFunction(selector=>document.querySelector(selector).scrollTop>50,feedSelector);
  await feed.evaluate(node=>node.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true})));
  const interrupted=await feed.evaluate(node=>node.scrollTop);await page.waitForTimeout(200);
  assert.ok(Math.abs(await feed.evaluate(node=>node.scrollTop)-interrupted)<3,'user input stops animation');
  await page.emulateMedia({reducedMotion:'reduce'});await arrow.waitFor();
  const remaining=await arrow.evaluate(node=>{node.click();const feed=document.querySelector('.message-feed,.conversation');return feed.scrollHeight-feed.clientHeight-feed.scrollTop;});
  assert.ok(remaining<3,'reduced motion jumps immediately');await page.emulateMedia({reducedMotion:'no-preference'});
  await card.evaluate(node=>{node.style.paddingBottom='';});
  await page.waitForFunction(()=>{const node=document.querySelector('.relay-reveal');return !node||['none','blur(0px)'].includes(getComputedStyle(node).filter);});
}
