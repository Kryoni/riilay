import { useState } from 'react';

// This local readout contains geometry only: no account, messages, or tokens.
export function readPhoneLayout(): string {
  const rect = (selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return null;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), height: Math.round(box.height), paddingTop: style.paddingTop, paddingBottom: style.paddingBottom };
  };
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:100lvh;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const safe = { top: style.paddingTop, bottom: style.paddingBottom, lvh: Math.round(probe.getBoundingClientRect().height) };
  probe.remove();
  const view = window.visualViewport;
  return JSON.stringify({
    build: 'phone-layout-8', standalone: !!(navigator as Navigator & { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches,
    iosHomeScreen: document.documentElement.dataset.iosHomeScreen, statusOutsidePage: document.documentElement.dataset.statusOutsidePage,
    screen: [screen.width, screen.height], inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], client: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    visual: view ? { height: Math.round(view.height), top: Math.round(view.offsetTop), pageTop: Math.round(view.pageTop), scale: view.scale } : null,
    scrollY: window.scrollY, keyboard: document.documentElement.dataset.keyboard, safe,
    body: rect('body'), root: rect('#root'), shell: rect('.web-shell'), chat: rect('.web-chat'), header: rect('.app-header'), footer: rect('.composer-area'), composer: rect('.composer'),
  }, null, 2);
}

export function PhoneLayout({ notify }: { notify: (text: string) => void }) {
  const [report, setReport] = useState(readPhoneLayout);
  return <details className="phone-layout"><summary>Phone layout details</summary><p>These measurements stay on your device. Copy them into this chat to help diagnose the spacing.</p><button className="secondary-button" onClick={async () => {
    const current = readPhoneLayout(); setReport(current);
    try { await navigator.clipboard.writeText(current); notify('Layout details copied'); }
    catch { notify('Select and copy the measurements below'); }
  }}>Copy layout details</button><pre tabIndex={0}>{report}</pre></details>;
}
