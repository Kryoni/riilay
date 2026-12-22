import { isDriveId, validateMessage } from './contracts.mjs';
import { folderBytes } from './usage.mjs';
const API='https://www.googleapis.com/drive/v3';
export function cleanupPolicy(properties={}) {
  const seconds=Number(properties.relayRetentionSeconds||0);
  if(!Number.isSafeInteger(seconds)||seconds<0||(seconds>0&&seconds<60)||seconds>315360000)throw new Error('The cleanup age is invalid. Reset it in Settings.');
  return {makeRoom:properties.relayAutoMakeRoom==='1',maxAgeSeconds:seconds||null,deletionMode:properties.relayCleanupDeletionMode==='permanent'?'permanent':'trash'};
}
export async function saveCleanupPolicy(drive,policy) {
  if(policy.deletionMode!==undefined&&!['trash','permanent'].includes(policy.deletionMode))throw new Error('Choose a cleanup action.');
  if(typeof policy.makeRoom!=='boolean'||(policy.maxAgeSeconds!==null&&(!Number.isSafeInteger(policy.maxAgeSeconds)||policy.maxAgeSeconds<60||policy.maxAgeSeconds>315360000)))throw new Error('Choose a cleanup duration between one minute and ten years.');
  const root=await drive.root(),folder=await drive.metadata(root);
  if(!isDriveId(root)||folder?.appProperties?.relayRoot!=='1')throw new Error('Your riilay folder is unavailable.');
  await drive.json(`${API}/files/${root}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{...folder?.appProperties,relayAutoMakeRoom:policy.makeRoom?'1':'0',relayRetentionSeconds:String(policy.maxAgeSeconds??0),relayCleanupDeletionMode:policy.deletionMode??'trash'}})});
}
export async function cleanupTransfers(drive,{requiredBytes=0,transferBytes=requiredBytes,excludeIds=[],now=Date.now()}={}) {
  const root=await drive.root(),folder=await drive.metadata(root);
  if(!isDriveId(root)||folder?.appProperties?.relayRoot!=='1')throw new Error('Your riilay folder is unavailable.');
  const policy=cleanupPolicy(folder?.appProperties);
  const raw=folder?.appProperties?.relayStorageLimitBytes;
  const limit=raw&&raw!=='0'?Number(raw):null;
  if(limit!==null&&(!Number.isSafeInteger(limit)||limit<=0))throw new Error('The riilay storage limit is invalid. Reset it in Settings.');
  if(policy.makeRoom&&limit!==null&&transferBytes>limit)throw new Error('This transfer is larger than your riilay storage limit. Increase the limit to send it.');
  const removed=[];
  const capacity=policy.makeRoom&&limit!==null;
  if(!policy.maxAgeSeconds&&!(capacity&&(requiredBytes>0||policy.deletionMode==='permanent')))return {removed,policy};
  const files=await drive.list(`${policy.deletionMode==='permanent'?'':'trashed = false and '}'${root}' in parents`);
  let used=folderBytes(files.filter(file=>!file.trashed));
  const groups=[];
  for(const manifest of files) {
    if(!isDriveId(manifest.id)||manifest.mimeType!=='application/json'||manifest.appProperties?.relayRole!=='message'||manifest.appProperties?.relayVersion!=='1')continue;
    let message;
    try {message=validateMessage(await drive.cleanupMessage(manifest.id));}
    catch(error){if(error.status===404||/Invalid|JSON|too large/.test(error.message))continue;throw error;}
    if(excludeIds.includes(message.id))continue;
    const attachments=files.filter(file=>isDriveId(file.id)&&file.mimeType!=='application/vnd.google-apps.folder'&&file.appProperties?.relayRole==='attachment'&&file.appProperties?.relayVersion==='1'&&file.appProperties?.relayTransfer===message.id&&message.attachments.some(attachment=>attachment.id===file.id));
    // Use Google's creation time, not a timestamp supplied inside a message.
    const times=[manifest,...attachments].map(file=>Date.parse(file.createdTime));
    if(times.some(time=>!Number.isFinite(time)))continue;
    const created=Math.max(...times);
    groups.push({manifest,messageId:message.id,attachments,created,bytes:folderBytes([manifest,...attachments].filter(file=>!file.trashed))});
  }
  groups.sort((a,b)=>a.created-b.created||a.manifest.id.localeCompare(b.manifest.id));
  const expired=groups.filter(group=>(policy.maxAgeSeconds&&group.created<=now-policy.maxAgeSeconds*1000)||(policy.deletionMode==='permanent'&&capacity&&group.manifest.trashed));
  const selected=[...expired];
  let planned=used-expired.reduce((sum,group)=>sum+group.bytes,0);
  if(policy.makeRoom&&limit!==null&&requiredBytes>0) {
    for(const group of groups) {if(planned+requiredBytes<=limit)break;if(selected.includes(group))continue;selected.push(group);planned-=group.bytes;}
    // Do not remove history if uploads still cannot fit (for example, unrelated files).
    if(planned+requiredBytes>limit)throw new Error('There is not enough removable riilay history to fit this transfer. Increase the limit or remove files in Drive.');
  }
  for(const group of selected) {
    // Keep the manifest until all attachments are trashed so an interrupted cleanup can retry.
    for(const file of [...group.attachments,group.manifest]) {
      try {
        if(policy.deletionMode==='permanent')await drive.request(`${API}/files/${file.id}`,{method:'DELETE'});
        else await drive.json(`${API}/files/${file.id}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});
      }
      catch(error){if(error.status!==404)throw error;}
    }
    used-=group.bytes;removed.push({manifestId:group.manifest.id,messageId:group.messageId});
  }
  if(selected.length)drive.invalidateUsage();
  return {removed,policy};
}
