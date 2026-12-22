import test from 'node:test';
import assert from 'node:assert/strict';
import {publicUrl,publicIp,parseMetadata,youtubeId,createPreview,previewRequest,boundedBytes} from '../worker/link-preview.mjs';
import {fetchLinkPreview} from '../desktop/link-preview.mjs';
const origin='https://riilay.example',env={APP_ORIGIN:origin,SESSION_KEY:Buffer.alloc(32,3).toString('base64url')};
const calls=[];
const mock=async(url,options={})=>{
  calls.push({url,options});assert.ok(!('Authorization' in (options.headers||{})));assert.ok(!('Cookie' in (options.headers||{})));
  if(url.startsWith('https://cloudflare-dns.com/')){assert.equal(options.redirect,'manual');return Response.json({Status:0,Answer:new URL(url).searchParams.get('type')==='A'?[{type:1,data:'93.184.216.34'}]:[]});}
  if(url.includes('/oembed?'))return Response.json({title:'A public video',author_name:'Video author',thumbnail_url:'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg'});
  if(url.includes('/api/link-preview'))return Response.json({title:'Page',site:'example.com',image:'/api/link-image?key=safe',favicon:'https://untrusted.test/icon'});
  if(url.endsWith('/icon.png')||url.endsWith('/hero.png'))return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}});
  return new Response('<title>Fallback</title><meta content="Page &amp; title" property="og:title"><meta name="description" content="A useful page"><meta property="og:image" content="/hero.png"><link href="/icon.png" rel="icon">',{headers:{'Content-Type':'text/html'}});
};
test('link previews reject private, credential-bearing and non-HTTPS links',()=>{
  for(const url of ['http://example.com','https://127.0.0.1','https://2130706433','https://[::1]','https://localhost','https://foo.internal','https://example.com:8443','https://user:pass@example.com','https://example.com/?access_token=private'])assert.throws(()=>publicUrl(url));
  for(const ip of ['10.0.0.1','127.0.0.1','169.254.169.254','172.16.0.1','192.168.1.1','100.64.0.1','198.18.0.1','::1','fc00::1','fe80::1','2001:db8::1'])assert.equal(publicIp(ip),false);
  assert.equal(publicIp('93.184.216.34'),true);assert.equal(publicIp('2606:4700::1111'),true);
});
test('page metadata is plain text, handles attribute ordering and resolves relative image/icon URLs',()=>{
  const result=parseMetadata('<meta content="Hello &amp; world" property="OG:TITLE"><link href="/icon.png" rel="shortcut icon"><meta name="description" content="&lt;script&gt;literal&lt;/script&gt;"><meta property="og:image" content="http://localhost/private">','https://example.com/page');
  assert.equal(result.title,'Hello & world');assert.equal(result.description,'<script>literal</script>');assert.equal(result.favicon,'https://example.com/icon.png');assert.equal(result.image,undefined);
  assert.equal(parseMetadata('<title>Plain page</title>','https://example.com/').image,undefined);
});
test('generic previews return encrypted image tickets; images require a valid ticket and safe media type',async()=>{
  const data=await createPreview('https://example.com/page',env,mock);assert.equal(data.title,'Page & title');assert.ok(data.image.startsWith('/api/link-image?key='));assert.ok(!data.image.includes('example.com'));
  const image=await previewRequest(new Request(origin+data.image),env,mock);assert.equal(image.status,200);assert.equal(image.headers.get('Content-Type'),'image/png');
  assert.equal((await previewRequest(new Request(origin+'/api/link-image?key=forged'),env,mock)).status,403);
});
test('YouTube uses a canonical public oEmbed request and supports watch, short and shortlink URLs',async()=>{
  for(const value of ['https://youtu.be/jNQXAC9IVRw','https://www.youtube.com/watch?v=jNQXAC9IVRw','https://youtube.com/shorts/jNQXAC9IVRw'])assert.equal(youtubeId(new URL(value)),'jNQXAC9IVRw');
  assert.equal(youtubeId(new URL('https://evil.example/watch?v=jNQXAC9IVRw')),null);
  const data=await createPreview('https://youtu.be/jNQXAC9IVRw?t=4',env,mock);assert.equal(data.provider,'YouTube');assert.equal(data.title,'A public video');assert.ok(data.image);
});
test('DNS and redirect checks block internal destinations before fetching them',async()=>{
  let fetchedTarget=false;
  await assert.rejects(createPreview('https://public.example.com/',env,async url=>{if(url.startsWith('https://cloudflare-dns.com/'))return Response.json({Status:0,Answer:[{type:1,data:'10.0.0.1'}]});fetchedTarget=true;}));assert.equal(fetchedTarget,false);
  await assert.rejects(createPreview('https://example.com/',env,async(url,options)=>url.startsWith('https://cloudflare-dns.com/')?mock(url,options):new Response(null,{status:302,headers:{Location:'https://127.0.0.1/admin'}})));
});
test('preview POST requires same-origin custom header and bounded request/response bodies',async()=>{
  const post=extra=>new Request(origin+'/api/link-preview',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Riilay-Preview':'1',...extra},body:JSON.stringify({url:'https://example.com/'})});
  assert.equal((await previewRequest(post({Origin:'https://evil.example'}),env,mock)).status,403);
  assert.equal((await previewRequest(post({}),env,mock)).status,200);
  await assert.rejects(boundedBytes(new Response(new Uint8Array(20)),10));
  assert.equal((await boundedBytes(new Response(new Uint8Array(20)),10,true)).length,10);
});
test('Windows calls only the riilay preview endpoint and restricts returned image URLs',async()=>{
  const data=await fetchLinkPreview('https://example.com/',async(url,options)=>{assert.equal(new URL(url).hostname,'dawn-feather-b084.ethan-831.workers.dev');assert.equal(options.redirect,'error');assert.ok(!options.headers.Authorization);return mock(url,options);});
  assert.ok(data.image.startsWith('https://dawn-feather-b084.ethan-831.workers.dev/api/link-image?key='));assert.equal(data.favicon,undefined);
  let fetched=false;await assert.rejects(fetchLinkPreview('https://example.com/#access_token=private',async()=>{fetched=true;}));assert.equal(fetched,false);
});
