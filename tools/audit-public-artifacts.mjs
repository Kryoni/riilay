import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const findings=[];
let checked=0;
async function scan(directory){
  for(const item of await readdir(directory,{withFileTypes:true})){
    const filename=path.join(directory,item.name);
    if(item.isDirectory()){await scan(filename);continue;}
    if(/client_secret|\.env|\.dev\.vars|relay-worker-secrets/i.test(item.name))findings.push(filename);
    if(!/\.(?:js|mjs|json|html|css|map|txt)$/.test(filename))continue;
    checked++;
    const content=await readFile(filename,'utf8');
    if(/GOCSPX-[A-Za-z0-9_-]{10,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))findings.push(filename);
  }
}
await scan('web-dist');
console.log(JSON.stringify({checkedPublicTextFiles:checked,credentialPatternMatches:[...new Set(findings)],limitation:'Pattern scan only; does not prove absence of every credential or past exposure.'},null,2));
if(findings.length)process.exitCode=1;
