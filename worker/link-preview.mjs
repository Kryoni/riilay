import {seal,open} from './auth.mjs';
import {publicUrl,publicIp} from '../desktop/preview-url.mjs';
export {publicUrl,publicIp} from '../desktop/preview-url.mjs';
const PURPOSE='riilay-link-image', LIMIT=256*1024, IMAGE_LIMIT=2*1024*1024;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function checkDns(host,fetcher){
  const answers=await Promise.all(['A','AAAA'].map(async type=>{
    let response;try{response=await fetcher('https://cloudflare-dns.com/dns-query?'+new URLSearchParams({name:host,type}),{headers:{Accept:'application/dns-json'},redirect:'manual',signal:AbortSignal.timeout(3000)});}catch(error){throw Object.assign(Error('DNS unavailable'),{previewCode:'dns_fetch_'+error.name});}
    if(!response.ok)throw Object.assign(Error('DNS unavailable'),{previewCode:'dns_http_'+response.status});let data;try{data=await response.json();}catch{throw Object.assign(Error('DNS unavailable'),{previewCode:'dns_json'});}if(data.Status!==0)throw Object.assign(Error('DNS unavailable'),{previewCode:'dns_answer'});return (data.Answer||[]).filter(a=>a.type===1||a.type===28).map(a=>a.data);
  }));
  const addresses=answers.flat();if(!addresses.length||!addresses.every(publicIp))throw Error('Private site');
}
export async function boundedBytes(response,limit,truncate=false){
  if(!truncate&&Number(response.headers.get('Content-Length')||0)>limit)throw Error('Response too large');
  const reader=response.body?.getReader();if(!reader)return new Uint8Array();const chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;if(size+value.length>limit){if(!truncate)throw Error('Response too large');chunks.push(value.subarray(0,limit-size));size=limit;break;}size+=value.length;chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
}
async function remote(value,fetcher,accept){
  let url=publicUrl(value);
  for(let step=0;step<3;step++){
    await checkDns(url.hostname,fetcher);
    let response;try{response=await fetcher(url.href,{redirect:'manual',headers:{Accept:accept,'User-Agent':'riilay-LinkPreview/1.0'},signal:AbortSignal.timeout(5000)});}catch(error){throw Object.assign(Error('Site unavailable'),{previewCode:'site_fetch_'+error.name});}
    if(response.status>=300&&response.status<400){const location=response.headers.get('Location');await response.body?.cancel();if(!location)throw Error('Invalid redirect');url=publicUrl(new URL(location,url).href);continue;}
    if(!response.ok){await response.body?.cancel();throw Object.assign(Error('Site unavailable'),{previewCode:'site_http_'+response.status});}return {response,url};
  }throw Error('Too many redirects');
}
const decode=value=>value.replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi,entity=>{const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'};if(named[entity.toLowerCase()])return named[entity.toLowerCase()];const code=entity[2].toLowerCase()==='x'?parseInt(entity.slice(3,-1),16):Number(entity.slice(2,-1));return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';});
const plain=value=>decode(String(value||'')).replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
export function parseMetadata(html,base){
  const meta=new Map();let favicon;
  for(const tag of html.matchAll(/<(meta|link)\b[^>]{0,4096}>/gi)){
    const attrs={};for(const match of tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[match[1].toLowerCase()]=decode(match[2]??match[3]??match[4]);
    if(tag[1].toLowerCase()==='meta'){const key=(attrs.property||attrs.name||'').toLowerCase();if(!meta.has(key))meta.set(key,attrs.content||'');}
    else if(!favicon&&/(?:^|\s)icon(?:\s|$)/i.test(attrs.rel||''))favicon=attrs.href;
  }
  const safe=value=>{if(!value)return undefined;try{return publicUrl(new URL(value,base).href).href;}catch{return undefined;}};
  return {title:plain(meta.get('og:title')||meta.get('twitter:title')||html.match(/<title\b[^>]*>([^<]{0,2000})<\/title>/i)?.[1]).slice(0,240),description:plain(meta.get('og:description')||meta.get('twitter:description')||meta.get('description')).slice(0,400),image:safe(meta.get('og:image')||meta.get('twitter:image')||''),favicon:safe(favicon||'/favicon.ico')};
}
export function youtubeId(url){
  const host=url.hostname.replace(/^www\./,'');const id=host==='youtu.be'?url.pathname.slice(1):['youtube.com','m.youtube.com'].includes(host)?url.searchParams.get('v')||url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]:null;
  return id&&/^[\w-]{11}$/.test(id)?id:null;
}
export async function createPreview(value,env,fetcher=(...args)=>fetch(...args)){
  const original=publicUrl(value);if(original.origin===env.APP_ORIGIN)throw Error('Preview unavailable');
  const id=youtubeId(original);let metadata;
  if(id){
    const endpoint='https://www.youtube.com/oembed?'+new URLSearchParams({url:'https://www.youtube.com/watch?v='+id,format:'json'});
    const {response}=await remote(endpoint,fetcher,'application/json');const data=JSON.parse(new TextDecoder().decode(await boundedBytes(response,32*1024)));
    metadata={title:plain(data.title).slice(0,240),description:plain(data.author_name).slice(0,200),image:publicUrl(data.thumbnail_url).href,favicon:'https://www.youtube.com/favicon.ico',provider:'YouTube'};
  }else{
    const {response,url}=await remote(original.href,fetcher,'text/html');if(!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('Content-Type')||''))throw Error('No page preview');
    metadata=parseMetadata(new TextDecoder().decode(await boundedBytes(response,LIMIT,true)),url);
  }
  const image=async value=>{if(!value)return undefined;try{const url=publicUrl(value);if(url.origin===env.APP_ORIGIN)return undefined;await checkDns(url.hostname,fetcher);return '/api/link-image?key='+encodeURIComponent(await seal({url:url.href,exp:Date.now()+10*60*1000},env,PURPOSE));}catch{return undefined;}};
  return {url:original.href,site:original.hostname.replace(/^www\./,''),title:metadata.title||original.hostname,description:metadata.description,provider:metadata.provider||'',image:await image(metadata.image),favicon:await image(metadata.favicon)};
}
let active=0;const attempts=new Map();
export async function previewRequest(request,env,fetcher=(...args)=>fetch(...args)){
  const url=new URL(request.url);if(!['/api/link-preview','/api/link-image'].includes(url.pathname))return null;
  if(url.origin!==env.APP_ORIGIN||!env.SESSION_KEY)return json({error:'Preview unavailable'},403);
  let stage='request';try{
    if(url.pathname==='/api/link-image'){
      if(request.method!=='GET')return json({error:'Method not allowed'},405);
      const data=await open(url.searchParams.get('key'),env,PURPOSE);if(!data?.url)return json({error:'Expired preview'},403);
      const {response}=await remote(data.url,fetcher,'image/avif,image/webp,image/png,image/jpeg,image/gif,image/x-icon,image/vnd.microsoft.icon');
      const type=(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();if(!['image/avif','image/webp','image/png','image/jpeg','image/gif','image/x-icon','image/vnd.microsoft.icon'].includes(type))throw Error('Unsupported image');
      return new Response(await boundedBytes(response,IMAGE_LIMIT),{headers:{'Content-Type':type,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}});
    }
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(request.headers.get('Origin')!==env.APP_ORIGIN||request.headers.get('X-Riilay-Preview')!=='1')return json({error:'Invalid origin'},403);
    const now=Date.now(),ip=request.headers.get('CF-Connecting-IP')||'unknown';for(const [key,value] of attempts)if(now-value.start>60000)attempts.delete(key);
    const counter=attempts.get(ip)||{start:now,count:0};if(counter.count>=60||active>=8||attempts.size>=256&&!attempts.has(ip))return json({error:'Try later'},429);counter.count++;attempts.set(ip,counter);
    if(Number(request.headers.get('Content-Length')||0)>4096)return json({error:'Invalid request'},413);
    stage='read_request';const body=new TextDecoder().decode(await boundedBytes(request,4096));stage='parse_request';const data=JSON.parse(body);active++;stage='create_preview';
    try{return json(await createPreview(data.url,env,fetcher));}finally{active--;}
  }catch(error){const known=['Invalid link','Preview only public HTTPS sites','Preview unavailable for private links','DNS unavailable','Private site','Response too large','Invalid redirect','Too many redirects','Site unavailable','No page preview','Unsupported image'];const reason=/^(?:dns_http_\d{3}|dns_json|dns_answer|site_http_\d{3}|(?:dns|site)_fetch_(?:TypeError|Error|TimeoutError|AbortError))$/.test(error.previewCode||'')?error.previewCode:known.includes(error.message)?error.message.toLowerCase().replaceAll(' ','_'):'unexpected_'+stage;return json({error:'Preview unavailable',reason},422);}
}
