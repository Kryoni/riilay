import { _electron as electron } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const profile = path.resolve('qa-artifacts', 'startup-' + randomUUID());
await mkdir(profile, { recursive: true });
const launcher = path.join(profile, 'delayed-startup.mjs');
await writeFile(launcher, `
import { RelayService } from ${JSON.stringify(pathToFileURL(path.resolve('desktop/service.mjs')).href)};
const initialize = RelayService.prototype.initialize;
RelayService.prototype.initialize = async function () {
  globalThis.relayInitializationFinished = false;
  await new Promise(resolve => { globalThis.relayReleaseInitialization = resolve; });
  const state = await initialize.call(this);
  globalThis.relayInitializationFinished = true;
  return state;
};
await import(${JSON.stringify(pathToFileURL(path.resolve('desktop/main.mjs')).href)});
`);
let application;
try {
  application = await electron.launch({ args: [launcher], env: { ...process.env, RELAY_QA_DIR: profile } });
  const page = await application.firstWindow();
  await page.waitForFunction(() => !!document.querySelector('.app-shell'));
  await page.waitForFunction(() => getComputedStyle(document.body).fontFamily.includes('Comfortaa'));
  assert.equal(await application.evaluate(() => globalThis.relayInitializationFinished), false);
  assert.equal(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true);
  assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).isDisabled(), true);
  await page.evaluate(() => { globalThis.relayStartupState = window.relay.state(); });
  await application.evaluate(() => globalThis.relayReleaseInitialization());
  const state = await page.evaluate(() => globalThis.relayStartupState);
  assert.equal(state.device.name, 'My Windows laptop');
  assert.equal(await application.evaluate(() => globalThis.relayInitializationFinished), true);
  await page.getByRole('button', { name: 'Try the local sandbox' }).click();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Ready after initialization');
  await page.getByRole('textbox', { name: 'Message', exact: true }).press('Enter');
  await page.getByText('Ready after initialization', { exact: true }).waitFor();
  console.log('Startup regression passed: window renders before saved data finishes loading; IPC waits for initialization; sending works afterward.');
} finally {
  if (application) await application.close();
}
