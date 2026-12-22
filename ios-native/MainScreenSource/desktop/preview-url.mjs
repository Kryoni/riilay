export function publicUrl(value){
  if(typeof value!=='string'||value.length>2048)throw Error('Invalid link');
  const url=new URL(value),host=url.hostname.toLowerCase().replace(/\.$/,'');
  if(url.protocol!=='https:'||url.username||url.password||url.port||!host.includes('.')||host.includes(':')||/^\d[\d.]*$/.test(host)||/(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/.test(host))throw Error('Preview only public HTTPS sites');
  const keys=[...url.searchParams.keys(),...new URLSearchParams(url.hash.slice(1)).keys()];
  if(keys.some(key=>/token|secret|password|signature|auth|code|key|credential|email/i.test(key)))throw Error('Preview unavailable for private links');
  url.hash='';return url;
}
export function publicIp(value){
  if(value.includes(':'))return /^[23][0-9a-f]{3}:/i.test(value)&&!/^2001:(?:0{1,4}:|db8:|2:|10:)|^2002:/i.test(value);
  const parts=value.split('.').map(Number);if(parts.length!==4||parts.some(v=>!Number.isInteger(v)||v<0||v>255))return false;
  const [a,b,c]=parts;return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
