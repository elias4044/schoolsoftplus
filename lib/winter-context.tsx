'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import {
  DEFAULT_WINTER,
  getWinterEffects,
  readWinterPreferences,
  type WinterPreferences,
} from '@/lib/winter-preferences';

const STORAGE_KEY = 'ssp_winter';
const listeners = new Set<() => void>();
let volatilePreferences: string | undefined;

function readStorage() {
  if (volatilePreferences !== undefined) return volatilePreferences;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribeToPreferences(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  }
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function subscribeToMonth(listener: () => void) {
  const interval = window.setInterval(listener, 60_000);
  document.addEventListener('visibilitychange', listener);
  return () => {
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', listener);
  };
}

const readMonth = () => new Date().getMonth() + 1;

const WinterContext = createContext<{
  preferences: WinterPreferences;
  month: number;
  updatePreferences: (changes: Partial<WinterPreferences>) => void;
}>({
  preferences: DEFAULT_WINTER,
  month: 0,
  updatePreferences: () => {},
});

export function WinterProvider({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore(subscribeToPreferences, readStorage, () => null);
  const month = useSyncExternalStore(subscribeToMonth, readMonth, () => 0);
  const preferences = useMemo(() => readWinterPreferences(raw), [raw]);
  const updatePreferences = useCallback((changes: Partial<WinterPreferences>) => {
    const current = readWinterPreferences(readStorage());
    const next = JSON.stringify({ ...current, ...changes });
    try {
      localStorage.setItem(STORAGE_KEY, next);
      volatilePreferences = undefined;
    } catch {
      volatilePreferences = next;
    }
    listeners.forEach((listener) => listener());
  }, []);

  return (
    <WinterContext.Provider value={{ preferences, month, updatePreferences }}>
      {children}
    </WinterContext.Provider>
  );
}

export function useWinter() {
  const { preferences, month, updatePreferences } = useContext(WinterContext);
  return { preferences, updatePreferences, effects: getWinterEffects(preferences, month) };
}
