import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { emptyState, restoreState, type PreviewState } from './model';

const KEY = 'relay-native-preview-v1';
interface PreviewContext {
  state: PreviewState;
  ready: boolean;
  error: string | null;
  update: (change: (current: PreviewState) => PreviewState) => Promise<void>;
  retrySave: () => Promise<void>;
  deviceId: string;
}
const Context = createContext<PreviewContext | null>(null);
export function PreviewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PreviewState>(emptyState);
  const current = useRef(state);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const writes = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [raw, savedId] = await Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(`${KEY}-device`)]);
      const restored = restoreState(raw);
      const id = savedId || randomUUID();
      if (!savedId) await AsyncStorage.setItem(`${KEY}-device`, id);
      if (mounted) { current.current = restored; setState(restored); setDeviceId(id); setReady(true); }
    })().catch(reason => { if (mounted) setError(reason instanceof Error ? reason.message : 'Could not read the saved preview.'); });
    return () => { mounted = false; };
  }, []);
  const persist = (next: PreviewState) => {
    const operation = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(KEY, JSON.stringify(next)));
    writes.current = operation;
    return operation.then(() => setError(null), reason => {
      setError('Could not save on this phone. Keep riilay open and tap Retry.');
      throw reason;
    });
  };
  const update = (change: (value: PreviewState) => PreviewState) => {
    if (!ready) return Promise.reject(new Error('Your saved preview is still loading.'));
    const next = change(current.current);
    current.current = next;
    setState(next);
    return persist(next);
  };
  return <Context.Provider value={{ state, ready, error, update, retrySave: () => persist(current.current), deviceId }}>{children}</Context.Provider>;
}
export function usePreview() {
  const context = useContext(Context);
  if (!context) throw new Error('PreviewProvider is missing.');
  return context;
}
