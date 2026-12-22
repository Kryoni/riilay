import {publicUrl} from './preview-url.mjs';
const origin='https://dawn-feather-b084.ethan-831.workers.dev';
export async function fetchLinkPreview(url,fetcher=fetch){
  url=publicUrl(url).href;
  const response=await fetcher(origin+'/api/link-preview',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Riilay-Preview':'1'},body:JSON.stringify({url}),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Preview unavailable');const data=await response.json();
  for(const key of ['image','favicon'])data[key]=typeof data[key]==='string'&&data[key].startsWith('/api/link-image?key=')?origin+data[key]:undefined;
  return data;
}
