import { app, BrowserWindow, ipcMain, dialog, shell, clipboard, nativeImage, safeStorage, Menu, session } from 'electron';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFile, copyFile, rm, rename, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { EncryptedStore } from './store.mjs';
import { AdaptivePoller } from './polling.mjs';
import { RelayService } from './service.mjs';
import { parseCredentials } from './oauth.mjs';
import { fetchLinkPreview } from './link-preview.mjs';
import { cleanShareCache, openWindowsShare, prepareShare } from './share.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const development = !app.isPackaged && process.env.RELAY_DEV_URL === 'http://127.0.0.1:5173';
if (!app.isPackaged && process.env.RELAY_QA_DIR) app.setPath('userData',path.resolve(process.env.RELAY_QA_DIR));
// Keep the existing profile after changing the displayed app name.
if (!process.env.RELAY_QA_DIR) app.setPath('userData',path.join(app.getPath('appData'),'Relay'));
app.setName('riilay');
if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  let window, service;
  let initialization = Promise.resolve();
  const page = development ? process.env.RELAY_DEV_URL : pathToFileURL(path.join(here,'../dist/index.html')).href;
  const validPage = url => development ? new URL(url).origin === new URL(page).origin : url.split('#')[0] === page;
  const handle = (name,operation) => ipcMain.handle('relay:' + name,async (event,...args) => {
    try {
      if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame || !validPage(event.senderFrame.url)) throw new Error('Untrusted application frame.');
      if (name !== 'window' && name !== 'activity') await initialization;
      return { ok: true, value: await operation(...args) };
    } catch(error) { return { ok: false, error: error.message || 'The operation could not be completed.' }; }
  });
  app.on('second-instance',() => { window?.show(); window?.focus(); });
  app.whenReady().then(async () => {
  let poller;
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: 'File', submenu: [{ role: 'close' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }
  ]) : null);
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onHeadersReceived((details,callback) => callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [development ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://dawn-feather-b084.ethan-831.workers.dev; connect-src 'self' ws://127.0.0.1:5173; media-src 'self' data: blob:; object-src 'none'; base-uri 'self'; frame-src 'none'" : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://dawn-feather-b084.ethan-831.workers.dev; connect-src 'none'; media-src 'self' data: blob:; object-src 'none'; base-uri 'self'; frame-src 'none'"] } }));
  window = new BrowserWindow({ width: 1400, height: 900, minWidth: 320, minHeight: 480, frame: process.platform === 'darwin', ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 12, y: 8 } } : {}), show: false, title: 'riilay', backgroundColor: '#fafafa', icon: path.join(here,process.platform === 'darwin' ? '../assets/relay.png' : '../assets/relay.ico'), webPreferences: { preload: path.join(here,'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, devTools: !app.isPackaged } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate',(event,url) => { if (!validPage(url)) event.preventDefault(); });
  window.webContents.on('will-attach-webview',event => event.preventDefault());
  const directory = app.getPath('userData');
  const shareDirectory = path.join(directory, 'share-cache');
  void cleanShareCache(shareDirectory).catch(() => {});
  service = new RelayService({ directory, store: new EncryptedStore(directory,safeStorage), openBrowser: url => shell.openExternal(url), changed: value => { if (!window.isDestroyed()) window.webContents.send('relay:changed',value); } });
  let startupError;
  initialization = service.initialize().catch(error => { startupError = error.message; });
  handle('state',() => { if (startupError) throw new Error(startupError); return service.snapshot(); });
  handle('import-credentials',async () => {
    const result = await dialog.showOpenDialog(window,{ title: 'Import Google Desktop OAuth JSON', properties:['openFile'], filters:[{name:'OAuth client JSON',extensions:['json']}] });
    if (result.canceled) return null;
    if ((await stat(result.filePaths[0])).size > 1024*1024) throw new Error('Choose the small OAuth client configuration JSON.');
    return service.credentials(parseCredentials(JSON.parse(await readFile(result.filePaths[0],'utf8'))));
  });
  handle('connect',() => service.connect()); handle('cancel-login',() => service.cancelLogin());
  handle('disconnect',() => service.disconnect()); handle('local-mode',() => service.localMode());
  handle('pick-files',async () => {
    const result = await dialog.showOpenDialog(window,{ title: 'Attach photos or files', properties:['openFile','multiSelections'] });
    if (result.canceled) return [];
    if (result.filePaths.length > 20) throw new Error('Attach up to 20 files at a time.');
    const files = [];
    try { for (const source of result.filePaths) files.push(await service.stagePath(source)); return files; }
    catch(error) { for (const file of files) await service.unstage(file.id); throw error; }
  });
  handle('stage-path',source => { if (typeof source !== 'string' || !path.isAbsolute(source)) throw new Error('Invalid attachment path.'); return service.stagePath(source); });
  handle('stage-bytes',file => service.stageBytes(file)); handle('unstage',id => service.unstage(id));
  handle('begin-stage',file=>service.beginStage(file));handle('stage-chunk',chunk=>service.stageChunk(chunk));handle('finish-stage',id=>service.finishStage(id));handle('cancel-stage',id=>service.cancelStage(id));
  handle('send',draft => service.send(draft)); handle('retry',id => service.retry(id)); handle('sync',() => service.sync()); handle('preview',id => service.preview(id));
  handle('activity',() => poller?.activity());
  handle('delete-transfer',(messageId,fileId,mode)=>service.deleteTransfer(messageId,fileId,mode));
  handle('link-preview',url => fetchLinkPreview(url));
  handle('copy-text',text => { if (typeof text !== 'string' || text.length > 32000) throw new Error('Invalid text.'); clipboard.writeText(text); });
  handle('copy-image',async id => {
    const file = service.attachment(id); if (!file.mimeType.startsWith('image/')) throw new Error('Choose an image to copy.');
    const image = nativeImage.createFromBuffer(await service.fileBytes(id,32*1024**2));
    if (image.isEmpty()) throw new Error('This image format cannot be copied. Download it instead.');
    const size = image.getSize(); if (size.width*size.height > 80000000) throw new Error('This image is too large to copy. Download it instead.');
    clipboard.writeImage(image);
  });
  handle('download',async id => {
    const file = service.attachment(id);
    const result = await dialog.showSaveDialog(window,{ title:'Download from riilay', defaultPath:path.join(app.getPath('downloads'),file.name) });
    if (result.canceled) return null;
    const temporary = result.filePath + '.relay-' + randomUUID() + '.tmp';
    try {
      if (file.path) await copyFile(file.path,temporary);
      else await pipeline(Readable.fromWeb(await service.drive.stream(id)),createWriteStream(temporary));
      if ((await stat(temporary)).size !== file.size) throw new Error('The download was incomplete. Please retry.');
      await rename(temporary,result.filePath); return { name: path.basename(result.filePath) };
    } catch(error) { await rm(temporary,{force:true}).catch(() => {}); throw error; }
  });
  handle('share',async data => {
    if (process.platform !== 'win32') throw new Error('Native sharing is available in the Windows app. Use Copy or Download on this device.');
    const payload = await prepareShare(service, shareDirectory, data);
    const helper = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked/assets/RelayShare.exe') : path.join(here, '../assets/RelayShare.exe');
    await openWindowsShare(helper, payload, window.getBounds());
  });
  handle('open-url',async value => {
    if (typeof value !== 'string' || value.length > 32000) throw new Error('Invalid link.');
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Only web links can be opened.');
    await shell.openExternal(url.href);
  });
  handle('open-link',async name => {
    const urls = { setup:'https://console.cloud.google.com/auth/overview', api:'https://console.cloud.google.com/apis/library/drive.googleapis.com', help:'https://developers.google.com/identity/protocols/oauth2/native-app' };
    if (name === 'drive') { if (service.mode !== 'google') throw new Error('Connect Google to open your riilay folder.'); const root = await service.drive.root(); return shell.openExternal('https://drive.google.com/drive/folders/' + root); }
    if (!urls[name]) throw new Error('Unknown link.'); return shell.openExternal(urls[name]);
  });
  handle('window',action => { if (action === 'minimize') window.minimize(); else if (action === 'maximize') window.isMaximized() ? window.unmaximize() : window.maximize(); else if (action === 'close') window.close(); });
  window.on('closed',() => { service.cancelLogin(); poller?.stop(); });
  app.on('window-all-closed',() => app.quit());
  window.once('ready-to-show',() => { window.show(); void initialization.then(() => { if (!startupError && !window.isDestroyed()) void service.sync(); }); });
  await window.loadURL(page);
  await initialization;
  if (window.isDestroyed()) return;
  poller = new AdaptivePoller(() => service.sync(), { visible: () => window.isVisible() && !window.isMinimized(), focused: () => window.isFocused() });
  poller.start();
  for (const event of ['focus','blur','minimize','restore','show','hide']) window.on(event,() => poller.visibilityChanged());
  }).catch(error => { dialog.showErrorBox('riilay could not start',error.message); app.quit(); });
}
