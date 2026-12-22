import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Message } from './types';

const PAGE_SIZE = 20;

// Mount only the newest page. Prepending older cards preserves the reader's
// position and avoids fetching their image previews before they are requested.
export function useMessageHistory(messages: Message[], scope: string, query: string, feed: RefObject<HTMLDivElement | null>) {
  const [boundary, setBoundary] = useState<{ scope: string; first: string } | null>(null);
  const pending = useRef<{ height: number; top: number } | null>(null);
  const previousTop = useRef(0);
  const firstIndex = boundary?.scope === scope ? messages.findIndex(message => message.id === boundary.first) : -1;
  const start = query ? 0 : firstIndex >= 0 ? firstIndex : Math.max(0, messages.length - PAGE_SIZE);
  const visible = query ? messages.filter(message => `${message.text} ${message.attachments.map(file => file.name).join(' ')}`.toLowerCase().includes(query.toLowerCase())) : messages.slice(start);
  const loadOlder = useCallback(() => {
    const element = feed.current;
    if (!element || query || start === 0 || pending.current) return;
    pending.current = { height: element.scrollHeight, top: element.scrollTop };
    setBoundary({ scope, first: messages[Math.max(0, start - PAGE_SIZE)].id });
  }, [feed, messages, query, scope, start]);
  useLayoutEffect(() => {
    const element = feed.current;
    if (element && pending.current) {
      element.scrollTop = pending.current.top + element.scrollHeight - pending.current.height;
      previousTop.current = element.scrollTop;
      pending.current = null;
    }
  }, [feed, visible[0]?.id]);
  useLayoutEffect(() => {
    const element = feed.current;
    if (!element) return;
    previousTop.current = element.scrollTop;
    const scroll = () => {
      const upwards = element.scrollTop < previousTop.current;
      previousTop.current = element.scrollTop;
      if (upwards && element.scrollTop < 180) loadOlder();
      else if (upwards && !query && boundary?.scope !== scope && messages[start]) {
        // Keep this page anchored if a new message arrives while reading it.
        setBoundary({ scope, first: messages[start].id });
      }
    };
    const wheel = (event: WheelEvent) => { if (event.deltaY < 0 && element.scrollTop < 180) loadOlder(); };
    element.addEventListener('scroll', scroll, { passive: true });
    element.addEventListener('wheel', wheel, { passive: true });
    return () => { element.removeEventListener('scroll', scroll); element.removeEventListener('wheel', wheel); };
  }, [feed, loadOlder, boundary, messages, query, scope, start]);
  return visible;
}
