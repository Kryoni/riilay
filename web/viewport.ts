// Only chat scrolls. Use CSS viewport height when closed: iOS can retain a
// smaller visualViewport and stale offsetTop after dismissing its keyboard.
export function installViewport(): void {
  const viewport = window.visualViewport;
  const root = document.documentElement;
  const standalone = !!(navigator as Navigator & { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches;
  root.dataset.standalone = String(standalone);
  // Home Screen Safari can omit version tokens from its user agent. Scope the
  // diagnostic flag to Apple devices without relying on a Safari version.
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || /iPhone|iPad|iPod/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  root.dataset.iosHomeScreen = String(standalone && appleMobile);
  const measure = document.createElement('div');
  measure.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;height:${standalone ? '100lvh' : '100dvh'};width:0;top:0;padding-top:var(--phone-safe-top,env(safe-area-inset-top,0px))`;
  document.body.append(measure);
  let frame = 0;
  let closedHeight = measure.getBoundingClientRect().height || window.innerHeight;
  const editing = () => document.activeElement?.matches('textarea,input:not([type=file])') ?? false;
  const update = () => {
    frame = 0;
    const mobile = window.matchMedia('(max-width:999px)').matches;
    // Fresh default-status-bar installs reserve the status region outside the
    // page (top inset 0). Older installs draw behind it (reported inset 62px).
    // Only the latter need the large viewport to reach the physical bottom.
    const statusOutsidePage = standalone && appleMobile && mobile && parseFloat(getComputedStyle(measure).paddingTop) === 0;
    const closedViewport = standalone && !statusOutsidePage ? '100lvh' : '100dvh';
    measure.style.height = closedViewport;
    root.dataset.statusOutsidePage = String(statusOutsidePage);
    if (mobile && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
    const height = viewport?.height || window.innerHeight;
    if (!editing()) closedHeight = measure.getBoundingClientRect().height || window.innerHeight;
    const keyboard = mobile && editing() && closedHeight - height > 100;
    root.dataset.keyboard = String(keyboard);
    // On the measured iOS Home Screen, dvh/innerHeight omit the 62px status
    // region even though the layer's origin is 0 and safe-area padding is needed.
    // Safari's keyboard animation temporarily pans its visual viewport. Moving
    // the entire fixed shell by that offset makes the header drop then rebound.
    // Anchor the shell at 0 and use the visual bottom for its available height.
    const visibleBottom = Math.min(closedHeight, height + Math.max(0, viewport?.offsetTop || 0));
    root.style.setProperty('--app-height', keyboard ? `${visibleBottom}px` : closedViewport);
    root.style.setProperty('--app-top', '0px');
    root.style.setProperty('--bottom-inset', keyboard ? '0px' : standalone ? 'max(0px, min(34px, var(--phone-safe-bottom)) - 8px)' : 'min(34px, var(--phone-safe-bottom))');
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', () => { schedule(); setTimeout(schedule, 350); });
  update();
}
