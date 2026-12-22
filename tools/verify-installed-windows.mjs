import { _electron as electron } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

const executablePath = process.argv[2];
if (!executablePath) throw new Error('Supply the installed Relay.exe path.');
const artifacts = path.resolve('qa-artifacts');
await mkdir(artifacts, { recursive: true });
let application;
const started = performance.now();
try {
  application = await electron.launch({ executablePath, timeout: 30000 });
  const page = await application.firstWindow();
  const windowMs = Math.round(performance.now() - started);
  await page.waitForFunction(() => !!document.querySelector('.app-shell'));
  const renderedMs = Math.round(performance.now() - started);
  const appInfo = await application.evaluate(({ app }) => ({ version: app.getVersion(), packaged: app.isPackaged, profileDirectory: app.getPath('userData') }));
  const expectedVersion = JSON.parse(await readFile('package.json','utf8')).version;
  assert.equal(appInfo.version, expectedVersion);
  assert.equal(appInfo.packaged, true);
  const state = await page.evaluate(() => window.relay.state());
  const readyMs = Math.round(performance.now() - started);
  await page.waitForFunction(() => { const feed = document.querySelector('.message-feed'); return feed && feed.scrollHeight - feed.clientHeight - feed.scrollTop < 3; });
  const renderedMessages = await page.locator('.message').count();
  assert.ok(renderedMessages <= 20);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#c15f3c');
  assert.equal(await page.getByRole('complementary',{name:'Recent files'}).isVisible(), true);
  assert.equal(await page.getByRole('navigation',{name:'Relay controls'}).isVisible(), true);
  await page.screenshot({ path: path.join(artifacts, `relay-installed-${expectedVersion}.png`) });
  await application.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(390,844));
  await page.locator('.compact-header').waitFor();
  assert.equal(await page.getByRole('complementary',{name:'Recent files'}).isVisible(),false);
  await page.screenshot({ path: path.join(artifacts, `relay-installed-${expectedVersion}-phone.png`) });
  const result = { ...appInfo, windowMs, renderedMs, readyMs, mode: state.mode, savedMessages: state.messages.length, renderedMessages, design: 'responsive phone/desktop, appearance in Settings, newest messages first' };
  await writeFile(path.join(artifacts, 'installed-startup.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (application) await application.close();
}
