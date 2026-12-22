import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptivePoller } from '../desktop/polling.mjs';

function fixture(options = {}) {
  let time = 0, next = 0, calls = 0; const timers = new Map();
  const poller = new AdaptivePoller(async () => { calls++; }, { now: () => time,
    setTimer: (fn, delay) => { const id = ++next; timers.set(id, { fn, at: time + delay }); return id; },
    clearTimer: id => timers.delete(id), ...options });
  return { poller, timers, calls: () => calls, time: value => { time = value; },
    next: async () => { const [id, timer] = [...timers].sort((a,b) => a[1].at-b[1].at)[0]; timers.delete(id); time = timer.at; await timer.fn(); } };
}

test('polling slows after inactivity and interaction restores fast checks without starving the timer', async () => {
  const f = fixture(); f.poller.start();
  for (let i=0;i<12;i++) await f.next();
  assert.equal(f.calls(),12); assert.equal([...f.timers.values()][0].at,90000);
  f.time(65000); f.poller.activity(); assert.equal([...f.timers.values()][0].at,70000);
  f.time(67000); f.poller.activity(); assert.equal([...f.timers.values()][0].at,70000);
  await f.next(); assert.equal(f.calls(),13); f.poller.stop(); assert.equal(f.timers.size,0);
});

test('web polling pauses in the background and checks immediately on return', async () => {
  let visible = true;
  const f = fixture({ visible: () => visible, pauseHidden: true }); f.poller.start();
  visible = false; f.poller.visibilityChanged(); assert.equal(f.timers.size,0);
  f.time(120000); visible = true; f.poller.visibilityChanged();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(f.calls(),1); assert.equal([...f.timers.values()][0].at,125000);
  f.poller.stop();
});

test('Windows polls less often when unfocused or minimized', () => {
  let focused = true, visible = true;
  const f = fixture({ focused: () => focused, visible: () => visible }); f.poller.start();
  focused = false; f.poller.visibilityChanged(); assert.equal([...f.timers.values()][0].at,30000);
  f.time(1000); f.poller.activity(); assert.equal([...f.timers.values()][0].at,30000);
  visible = false; f.poller.visibilityChanged(); assert.equal([...f.timers.values()][0].at,61000);
  f.poller.stop();
});

test('a slow refresh cannot overlap another refresh or survive shutdown with a new timer', async () => {
  let release, calls = 0;
  const f = fixture(); f.poller.sync = () => { calls++; return new Promise(resolve => { release=resolve; }); };
  f.poller.start(); const pending = f.next();
  f.poller.visibilityChanged(); await f.poller.tick(); assert.equal(calls,1);
  f.poller.stop(); release(); await pending; assert.equal(f.timers.size,0);
});
