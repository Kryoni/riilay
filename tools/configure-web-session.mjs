// One-time import: credentials go directly to Cloudflare secrets over stdin.
// Neither the credentials nor the generated cookie key are written to the build.
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import path from 'node:path';
const filename=process.argv[2];
if(!filename) throw new Error('Pass the downloaded Relay Web OAuth JSON path.');
const config=JSON.parse(await readFile(filename,'utf8'))?.web;
const clientId='631761294673-ipqc43ac39fvuim0ejugc7k5ei7ts9cp.apps.googleusercontent.com';
if(config?.client_id!==clientId || typeof config.client_secret!=='string' || !config.client_secret.startsWith('GOCSPX-')) throw new Error('Use the Relay Web OAuth client JSON.');
const child=spawn(process.execPath,[path.resolve('node_modules/wrangler/bin/wrangler.js'),'secret','bulk'],{stdio:['pipe','inherit','inherit'],env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
child.stdin.end(JSON.stringify({GOOGLE_CLIENT_SECRET:config.client_secret,SESSION_KEY:randomBytes(32).toString('base64url')}));
child.on('error',()=>{console.error('Could not start the Cloudflare secret importer.');process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code ?? 1;});
