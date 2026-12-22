import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { prepareShare, shareFilename, openWindowsShare } from '../desktop/share.mjs';

test('sharing downloads only the selected attachment and verifies its bytes', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'relay-share-test-'));
  try {
    const bytes = Buffer.from('Private test file');
    const service = { attachment: id => { assert.equal(id, 'known-id'); return { name: '../test.txt', size: bytes.length }; }, drive: { stream: async id => { assert.equal(id, 'known-id'); return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }); } } };
    const result = await prepareShare(service, folder, { fileId: 'known-id' });
    assert.ok(result.file.startsWith(folder + path.sep)); assert.equal(path.basename(result.file), 'test.txt'); assert.deepEqual(await readFile(result.file), bytes);
    service.attachment = () => ({ name: 'bad.txt', size: bytes.length + 1 });
    await assert.rejects(prepareShare(service, folder, { fileId: 'known-id' }), /incomplete/);
    const names = (await Promise.all((await readdir(folder)).map(name => readdir(path.join(folder, name))))).flat();
    assert.deepEqual(names, ['test.txt']);
  } finally { const checked = path.resolve(folder); assert.ok(checked.startsWith(path.resolve(os.tmpdir()) + path.sep)); assert.match(path.basename(checked), /^relay-share-test-/); await rm(checked, { recursive: true, force: true }); }
});

test('share requests reject arbitrary paths, empty text and oversized text', async () => {
  await assert.rejects(prepareShare({}, '', { file: 'C:\\Windows\\secret.txt' }), /Choose/);
  await assert.rejects(prepareShare({}, '', { text: 'x'.repeat(32001) }), /Invalid/);
  assert.deepEqual(await prepareShare({}, '', { text: 'A note' }), { text: 'A note' });
  assert.equal(shareFilename('C:\\other\\file.txt'), 'file.txt'); assert.equal(shareFilename('CON.txt'), 'riilay-CON.txt'); assert.equal(shareFilename('..'), 'riilay-file');
});

test('native sharing passes content on stdin without using a shell', async () => {
  let request;
  const fakeSpawn = (executable, args, options) => {
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.stdin = new EventEmitter(); child.kill = () => {};
    child.stdin.end = value => { request = { executable, args, options, value }; queueMicrotask(() => child.stdout.emit('data', Buffer.from('READY\n'))); };
    return child;
  };
  const payload = { text: 'Private content with $(shell) and "quotes"' };
  await openWindowsShare('RelayShare.exe', payload, { x: 100, y: 200, width: 800, height: 600 }, fakeSpawn);
  assert.deepEqual(request.args, ['500', '500']); assert.equal(request.options.windowsHide, true); assert.equal(request.options.shell, undefined); assert.deepEqual(JSON.parse(request.value), payload);
  const failureSpawn = () => {
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.stdin = new EventEmitter(); child.kill = () => {};
    child.stdin.end = () => queueMicrotask(() => child.emit('exit', 1)); return child;
  };
  await assert.rejects(openWindowsShare('missing.exe', payload, { x: 0, y: 0, width: 100, height: 100 }, failureSpawn), /could not open/);
});
