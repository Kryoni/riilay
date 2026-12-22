import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

// Follow new messages and image/layout changes while at the bottom. Sending
// explicitly returns to the newest message even when reading older history.
export function useChatScroll(feed: RefObject<HTMLDivElement | null>, latest: string) {
  const following = useRef(true);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const previousLatest = useRef(latest);
  const cancelJump = useRef<(() => void) | null>(null);
  const scrollToBottom = useCallback(() => {
    cancelJump.current?.();
    following.current = true;
    setShowJumpToBottom(false);
    setHasNewMessages(false);
    const element = feed.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [feed]);
  const jumpToBottom = useCallback(() => {
    cancelJump.current?.();
    const element = feed.current;
    if (!element) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { scrollToBottom(); return; }
    const properties = ['overflow', 'scroll-behavior', '-webkit-overflow-scrolling'];
    const saved = properties.map(name => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]);
    let frame = 0;
    const start = element.scrollTop;
    const distance = Math.max(0, element.scrollHeight - element.clientHeight - start);
    const duration = Math.min(1500, 380 + 240 * Math.log1p(distance / Math.max(1, element.clientHeight)));
    const interrupt = () => {
      restore();
      const remaining = element.scrollHeight - element.clientHeight - element.scrollTop;
      following.current = remaining < 80;
      setShowJumpToBottom(remaining > 160);
    };
    const key = (event: KeyboardEvent) => { if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) interrupt(); };
    const restore = () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('wheel', interrupt);
      element.removeEventListener('touchstart', interrupt);
      element.removeEventListener('pointerdown', interrupt);
      element.removeEventListener('keydown', key);
      for (const [name, value, priority] of saved) {
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      }
      cancelJump.current = null;
    };
    cancelJump.current = restore;
    following.current = false;
    setShowJumpToBottom(false);
    setHasNewMessages(false);
    element.addEventListener('wheel', interrupt, {passive:true});
    element.addEventListener('touchstart', interrupt, {passive:true});
    element.addEventListener('pointerdown', interrupt, {passive:true});
    element.addEventListener('keydown', key);
    // Recreate the scrolling layer to stop Safari's touch deceleration, rather
    // than just changing scrollTop while its momentum continues to run.
    element.style.setProperty('overflow', 'hidden');
    element.style.setProperty('scroll-behavior', 'auto');
    element.style.setProperty('-webkit-overflow-scrolling', 'auto');
    element.getBoundingClientRect();
    frame = requestAnimationFrame(now => {
      const overflow = saved[0];
      if (overflow[1]) element.style.setProperty(overflow[0], overflow[1], overflow[2]);
      else element.style.removeProperty(overflow[0]);
      const animate = (timestamp: number) => {
        const progress = Math.min(1, (timestamp - now) / duration);
        const eased = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        // Recalculate the destination as images finish loading or new messages arrive.
        const bottom = Math.max(0, element.scrollHeight - element.clientHeight);
        element.scrollTop = start + (bottom - start) * eased;
        if (progress < 1) frame = requestAnimationFrame(animate);
        else { restore(); scrollToBottom(); }
      };
      frame = requestAnimationFrame(animate);
    });
  }, [feed, scrollToBottom]);
  useLayoutEffect(() => () => cancelJump.current?.(), []);
  useLayoutEffect(() => {
    const element = feed.current;
    if (!element) return;
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (cancelJump.current) return;
        if (following.current) scrollToBottom();
        else setShowJumpToBottom(element.scrollHeight - element.clientHeight - element.scrollTop > 160);
      });
    };
    const onScroll = () => {
      if (cancelJump.current) return;
      const distance = element.scrollHeight - element.clientHeight - element.scrollTop;
      following.current = distance < 80;
      setShowJumpToBottom(distance > 160);
      if (following.current) setHasNewMessages(false);
    };
    const resize = new ResizeObserver(follow);
    const observe = () => {
      resize.disconnect(); resize.observe(element);
      for (const child of element.children) resize.observe(child);
      follow();
    };
    const mutations = new MutationObserver(observe);
    observe(); mutations.observe(element, { childList: true });
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); element.removeEventListener('scroll', onScroll); };
  }, [feed, scrollToBottom]);
  useLayoutEffect(() => {
    const previous = previousLatest.current;
    const scope = (value: string) => value.slice(0, value.lastIndexOf(':'));
    if (scope(previous) !== scope(latest)) following.current = true;
    if (following.current) scrollToBottom();
    else if (previous !== latest) setHasNewMessages(true);
    previousLatest.current = latest;
  }, [latest, scrollToBottom]);
  return { scrollToBottom, jumpToBottom, showJumpToBottom, hasNewMessages };
}
