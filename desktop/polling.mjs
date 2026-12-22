// Shared foreground/idle policy. Syncs never overlap, even on a slow connection.
export class AdaptivePoller {
  constructor(sync, { visible = () => true, focused = () => true, pauseHidden = false,
    now = () => Date.now(), setTimer = (fn, delay) => setTimeout(fn, delay), clearTimer = timer => clearTimeout(timer) } = {}) {
    Object.assign(this, { sync, visible, focused, pauseHidden, now, setTimer, clearTimer });
    this.lastActivity = now(); this.stopped = true; this.running = false;
  }
  delay() {
    if (!this.visible()) return this.pauseHidden ? null : 60000;
    return this.focused() && this.now() - this.lastActivity < 60000 ? 5000 : 30000;
  }
  schedule() {
    this.clearTimer(this.timer);
    if (this.stopped || this.running) return;
    const delay = this.delay();
    if (delay !== null) this.timer = this.setTimer(() => this.tick(), delay);
    this.timer?.unref?.();
  }
  start() { this.stopped = false; this.lastActivity = this.now(); this.schedule(); }
  stop() { this.stopped = true; this.clearTimer(this.timer); }
  activity() {
    const previous = this.delay();
    this.lastActivity = this.now();
    if (previous !== this.delay()) this.schedule();
  }
  visibilityChanged() {
    this.lastActivity = this.now();
    this.clearTimer(this.timer);
    if (!this.stopped && this.visible() && this.focused()) void this.tick();
    else this.schedule();
  }
  async tick() {
    if (this.stopped || this.running || this.delay() === null) return;
    this.running = true;
    try { await this.sync(); }
    catch { /* The client service reports sync errors in its state. */ }
    finally { this.running = false; this.schedule(); }
  }
}
