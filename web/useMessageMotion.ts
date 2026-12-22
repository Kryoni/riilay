import { useEffect, useRef, useState } from 'react';
import type { Message } from '../src/types';

// Hydrated history and account changes never receive entrance animations.
export function useMessageMotion(messages: Message[], scope: string, loaded: boolean, query: string) {
  const previous = useRef<{ scope: string; statuses: Map<string, string> } | null>(null);
  const [motion, setMotion] = useState({ fresh: new Set<string>(), failed: new Set<string>() });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!loaded) return;
    const statuses = new Map(messages.map(message => [message.id, message.status]));
    const old = previous.current;
    previous.current = { scope, statuses };
    if (!old || old.scope !== scope) { setMotion({ fresh: new Set(), failed: new Set() }); return; }
    const fresh = new Set(messages.filter(message => !old.statuses.has(message.id)).map(message => message.id));
    const failed = new Set(messages.filter(message => message.status === 'failed' && old.statuses.get(message.id) !== 'failed').map(message => message.id));
    if (!fresh.size && !failed.size) return;
    setMotion({ fresh, failed }); clearTimeout(timer.current);
    timer.current = setTimeout(() => setMotion({ fresh: new Set(), failed: new Set() }), 310);
  }, [messages, scope, loaded]);
  useEffect(() => { setMotion({ fresh: new Set(), failed: new Set() }); }, [query]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return motion;
}
