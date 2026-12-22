import {build} from 'vite';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
await build({configFile:path.join(root,'vite.ios.config.ts')});
const output=path.join(root,'ios-native/Relay/WebUI');
// A classic IIFE works from a read-restricted file:// WKWebView without
// enabling private file-access flags or relaxing CORS for local ES modules.
const html=await readFile(path.join(output,'index.html'),'utf8');
await writeFile(path.join(output,'index.html'),html.replace('type="module"','defer').replaceAll(' crossorigin',''));
const button=await readFile('web/public/branding/google-signin-light.svg','utf8');
const label=button.slice(button.indexOf('<path d="M46.032'),button.indexOf('<defs>'));
const google=`<g transform="translate(12 10) scale(1.111111)">
<path fill="#4285F4" d="M17.64 9.2045c0-.6382-.0573-1.2518-.1636-1.8409H9v3.481h4.8436c-.2086 1.125-.8427 2.078-1.7959 2.716v2.258h2.909C16.6595 14.2486 17.64 11.94 17.64 9.2045Z"/>
<path fill="#34A853" d="M9 18c2.43 0 4.4673-.8059 5.9564-2.1818l-2.909-2.2582C11.2418 14.1 10.2109 14.4 9 14.4c-2.3441 0-4.3282-1.5832-5.0359-3.7105H.9568v2.3318C2.4377 15.9627 5.4818 18 9 18Z"/>
<path fill="#FBBC05" d="M3.9641 10.6895C3.7841 10.1495 3.6818 9.5727 3.6818 9s.1023-1.1495.2823-1.6895V4.9786H.9568C.3477 6.1882 0 7.56 0 9s.3477 2.8118.9568 4.0214l3.0073-2.3319Z"/>
<path fill="#EA4335" d="M9 3.6c1.3214 0 2.5077.4541 3.4405 1.3459l2.5804-2.5804C13.4632.9136 11.4259 0 9 0 5.4818 0 2.4377 2.0373.9568 4.9786L3.9641 7.3105C4.6718 5.1832 6.6559 3.6 9 3.6Z"/></g>`;
const svg=`<svg width="180" height="40" viewBox="0 0 180 40" xmlns="http://www.w3.org/2000/svg"><rect x=".5" y=".5" width="179" height="39" rx="19.5" fill="white" stroke="#747775"/>${google}${label}</svg>`;
await mkdir('ios-native/MainScreenSource',{recursive:true});
await writeFile('ios-native/MainScreenSource/google-signin.svg',svg);
await sharp(Buffer.from(svg)).resize(540,120).png().toFile('ios-native/Relay/Assets.xcassets/GoogleSignIn.imageset/image.png');
await writeFile('ios-native/Relay/Assets.xcassets/GoogleSignIn.imageset/Contents.json',JSON.stringify({images:[{filename:'image.png',idiom:'universal',scale:'3x'}],info:{author:'xcode',version:1},properties:{'template-rendering-intent':'original'}},null,2));
const inputs=['web/design.css','src/Brand.tsx','src/Design.tsx','src/LinkPreview.tsx','desktop/preview-url.mjs','ios-ui/main.tsx','ios-ui/scroll.ts','ios-ui/ItemMenu.tsx','ios-ui/native.css','ios-ui/index.html','vite.ios.config.ts'];
const hashes={};
for(const file of inputs){const data=await readFile(file);hashes[file]=createHash('sha256').update(data).digest('hex');const dest=path.join('ios-native/MainScreenSource',file);await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,data);}
await writeFile('ios-native/MainScreenSource/provenance.json',JSON.stringify({version:'1.1.25',webDeployment:'981c7876-66b9-473d-aa03-d3704d159d97',inputs:hashes},null,2));
console.log('Built bundled website UI and four-color, original-rendering Google button.');
