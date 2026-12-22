const { contextBridge, ipcRenderer, webUtils } = require('electron');
const invoke = async (channel, ...args) => {
  const response = await ipcRenderer.invoke(channel,...args);
  if (!response.ok) throw new Error(response.error);
  return response.value;
};
contextBridge.exposeInMainWorld('relay', {
  state: () => invoke('relay:state'),
  importCredentials: () => invoke('relay:import-credentials'),
  connect: () => invoke('relay:connect'),
  cancelLogin: () => invoke('relay:cancel-login'),
  disconnect: () => invoke('relay:disconnect'),
  localMode: () => invoke('relay:local-mode'),
  pickFiles: () => invoke('relay:pick-files'),
  stageFile: async file => {
    const path=webUtils.getPathForFile(file);if(path)return invoke('relay:stage-path',path);
    const id=await invoke('relay:begin-stage',{name:file.name,size:file.size,mimeType:file.type});
    try{for(let offset=0;offset<file.size;offset+=4*1024**2)await invoke('relay:stage-chunk',{id,offset,bytes:new Uint8Array(await file.slice(offset,offset+4*1024**2).arrayBuffer())});return await invoke('relay:finish-stage',id);}
    catch(error){await invoke('relay:cancel-stage',id).catch(()=>{});throw error;}
  },
  unstage: id => invoke('relay:unstage',id),
  send: draft => invoke('relay:send',draft),
  retry: id => invoke('relay:retry',id),
  deleteTransfer:(messageId,fileId,mode)=>invoke('relay:delete-transfer',messageId,fileId,mode),
  sync: () => invoke('relay:sync'),
  activity: () => invoke('relay:activity'),
  preview: id => invoke('relay:preview',id),
  download: id => invoke('relay:download',id),
  copyText: text => invoke('relay:copy-text',text),
  copyImage: id => invoke('relay:copy-image',id),
  openLink: name => invoke('relay:open-link',name),
  openUrl: url => invoke('relay:open-url',url),
  linkPreview: url => invoke('relay:link-preview',url),
  share: data => invoke('relay:share',data),
  window: action => invoke('relay:window',action),
  onState: callback => { const handler = (_event,state) => callback(state); ipcRenderer.on('relay:changed',handler); return () => ipcRenderer.removeListener('relay:changed',handler); }
});
