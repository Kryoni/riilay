// User deceleration and our jump must never own the scroller at the same time.
// Lock/rebuild its scrolling layer before animating measured DOM positions.
export class FeedPosition {
  following = true;
  animating = false;
  private frame = 0;
  private generation = 0;
  private reading = false;
  private settleTimer?: ReturnType<typeof setTimeout>;
  private savedStyles: [string,string,string][] | null = null;
  private anchor: {node:HTMLElement;y:number}|null = null;
  private knownHeight = 0;
  private knownViewport = 0;
  private correctedOffset: number|null = null;
  constructor(readonly feed: HTMLElement, readonly changed: (away: boolean) => void) {}
  bottom() { return Math.max(0, this.feed.scrollHeight - this.feed.clientHeight); }
  private distance() { return Math.max(0, this.bottom() - Math.max(0, this.feed.scrollTop)); }
  // Visibility follows actual distance, not the auto-follow flag or velocity.
  measure() { this.changed(this.distance() > 2); }
  private settling() {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => { this.reading = false; this.measure(); }, 140);
  }
  get userScrolling() { return this.reading && !this.animating; }
  private captureAnchor() {
    const bounds=this.feed.getBoundingClientRect();
    const edge=Math.max(bounds.top,(this.feed.parentElement?.querySelector('.top-stack')?.getBoundingClientRect().bottom??bounds.top)+10);
    const node=Array.from(this.feed.querySelectorAll<HTMLElement>('[data-message-id]')).find(node=>node.getBoundingClientRect().bottom>edge);
    this.anchor=node?{node,y:node.getBoundingClientRect().top-bounds.top}:null;
  }
  private restoreAnchor() {
    if(!this.anchor?.node.isConnected){this.captureAnchor();return;}
    const delta=this.anchor.node.getBoundingClientRect().top-this.feed.getBoundingClientRect().top-this.anchor.y;
    if(Math.abs(delta)>.5){this.feed.scrollTop+=delta;this.correctedOffset=this.feed.scrollTop;}
  }
  beforeUpdate() { this.layout();if(!this.following&&!this.animating)this.captureAnchor(); }
  read() { this.cancel(); this.reading = true; this.following = false; this.captureAnchor(); this.settling(); this.measure(); }
  scrolled() {
    // WebKit can deliver a scroll event for DOM growth before ResizeObserver.
    // Restore the old anchor before accepting any new reading position.
    if(!this.animating&&(this.knownHeight!==this.feed.scrollHeight||this.knownViewport!==this.feed.clientHeight)){this.layout();return;}
    if(this.correctedOffset!==null&&Math.abs(this.feed.scrollTop-this.correctedOffset)<1){this.correctedOffset=null;this.measure();return;}
    this.correctedOffset=null;
    if (!this.animating && this.reading) { this.following = this.distance() <= 2; this.settling(); }
    if(!this.animating&&!this.following)this.captureAnchor();
    this.measure();
  }
  layout() {
    if(!this.animating){
      if(this.following&&!this.reading){this.feed.scrollTop=this.bottom();this.anchor=null;}
      else if(!this.following)this.restoreAnchor();
    }
    this.knownHeight=this.feed.scrollHeight;this.knownViewport=this.feed.clientHeight;
    this.measure();
  }
  private restore() {
    if (!this.savedStyles) return;
    for (const [name,value,priority] of this.savedStyles) {
      if (value) this.feed.style.setProperty(name,value,priority); else this.feed.style.removeProperty(name);
    }
    this.savedStyles = null;
  }
  cancel() {
    ++this.generation; cancelAnimationFrame(this.frame); clearTimeout(this.settleTimer);
    this.animating = false; this.reading = false; this.restore();
  }
  private stopMomentum(from:number) {
    const properties = ['overflow','overflow-x','overflow-y','scroll-behavior','-webkit-overflow-scrolling','scroll-snap-type','overscroll-behavior'];
    this.savedStyles = properties.map(name => [name,this.feed.style.getPropertyValue(name),this.feed.style.getPropertyPriority(name)]);
    this.feed.style.setProperty('overflow','hidden');
    this.feed.style.setProperty('scroll-behavior','auto');
    this.feed.style.setProperty('-webkit-overflow-scrolling','auto');
    this.feed.style.setProperty('scroll-snap-type','none');
    this.feed.style.setProperty('overscroll-behavior','none');
    this.feed.getBoundingClientRect();this.feed.scrollTop=from;
  }
  preparePrepend() {
    this.cancel();this.following=false;
    // Capture at response time, after stopping inertia at the current offset.
    // Future image/row resizes continue to preserve this same visible row.
    this.stopMomentum(Math.max(0,Math.min(this.bottom(),this.feed.scrollTop)));
    this.captureAnchor();
    const generation=this.generation;
    this.frame=requestAnimationFrame(()=>{if(generation===this.generation){this.restore();this.measure();}});
  }
  jump(animated = false) {
    this.cancel(); this.anchor=null; this.following = true; this.animating = true;
    const generation = this.generation;
    const from = Math.max(0,Math.min(this.bottom(),this.feed.scrollTop));
    // Commit removal of the native kinetic scrolling layer, retaining the
    // current offset. Keep it locked until completion or fresh user input.
    this.stopMomentum(from);
    this.measure();
    const finish = () => {
      if (generation !== this.generation) return;
      this.feed.scrollTop = this.bottom(); this.restore();
      this.animating = false; this.following = true; this.measure();
    };
    if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.feed.scrollTop = this.bottom(); this.measure();
      this.frame = requestAnimationFrame(finish); return;
    }
    // Allow WebKit one rendered frame to stop deceleration before the first
    // animation frame. Late image/history sizes update the destination only.
    this.frame = requestAnimationFrame(start => {
      if (generation !== this.generation) return;
      const tick = (now: number) => {
        if (generation !== this.generation) return;
        const p = Math.min(1, (now - start) / 420);
        this.feed.scrollTop = Math.max(0, Math.min(this.bottom(), from + (this.bottom() - from) * (1 - Math.pow(1 - p, 3))));
        this.measure();
        if (p < 1) this.frame = requestAnimationFrame(tick); else finish();
      };
      this.frame = requestAnimationFrame(tick);
    });
  }
}
