import {isDriveId,validateMessage} from './contracts.mjs';
import {cleanupPolicy} from './cleanup.mjs';
const API='https://www.googleapis.com/drive/v3';
export async function deleteTransfer(drive,{messageId,fileId,expectedMode}) {
  if(!isDriveId(messageId)||(fileId&&!isDriveId(fileId)))throw new Error('Invalid transfer.');
  const root=await drive.root(),folder=await drive.metadata(root);
  if(!isDriveId(root)||folder?.appProperties?.relayRoot!=='1')throw new Error('Your riilay folder is unavailable.');
  const mode=cleanupPolicy(folder.appProperties).deletionMode;
  if(mode!==expectedMode)throw new Error('The cleanup setting changed. Choose Delete again to confirm the current action.');
  const files=await drive.list(`${mode==='permanent'?'':'trashed = false and '}'${root}' in parents`);
  let manifest,message;
  for(const file of files){
    if(!isDriveId(file.id)||file.mimeType!=='application/json'||file.appProperties?.relayRole!=='message'||file.appProperties?.relayVersion!=='1')continue;
    try{const candidate=validateMessage(await drive.cleanupMessage(file.id));if(candidate.id===messageId){manifest=file;message=candidate;break;}}
    catch(error){if(error.status===404||/Invalid|JSON|too large/.test(error.message))continue;throw error;}
  }
  if(!manifest)throw new Error('This transfer is no longer available. Refresh your history.');
  if(fileId&&!message.attachments.some(file=>file.id===fileId))throw new Error('This file is no longer part of the transfer.');
  const attachments=files.filter(file=>file.mimeType!=='application/vnd.google-apps.folder'&&file.appProperties?.relayRole==='attachment'&&file.appProperties?.relayVersion==='1'&&file.appProperties?.relayTransfer===messageId&&message.attachments.some(attachment=>attachment.id===file.id)&&(!fileId||file.id===fileId));
  const updated=fileId?{...message,attachments:message.attachments.filter(file=>file.id!==fileId)}:null;
  const keep=updated&&(updated.text.trim()||updated.attachments.length)?updated:null;
  for(const file of [...attachments,...(keep?[]:[manifest])]){
    try{if(mode==='permanent')await drive.request(`${API}/files/${file.id}`,{method:'DELETE'});else await drive.json(`${API}/files/${file.id}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});}
    catch(error){if(error.status!==404)throw error;}
  }
  if(keep)await drive.replaceCleanupMessage(manifest.id,keep);
  drive.invalidateUsage();
  return {manifestId:manifest.id,message:keep,mode};
}
