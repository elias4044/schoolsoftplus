'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';

import { AccountTransition } from '@/components/account-transition';

import { ACCOUNT_CHANGE_EVENT, type SavedAccount } from './account-contract';
import {
  accountFetch,
  browserActiveAccount,
  browserSessionCookie,
  currentDocumentAccount,
} from './browser-accounts';
import { clearCache } from './cache';
import { refreshSessionToken } from './session-refresh';
import { resetSession, useSession } from './useSession';

export interface AuthSession {
  school: string;
  username: string;
  userId: string;
  name?: string;
  theme: string;
  authType?: 'classic' | 'authv2';
}

interface AuthContextValue {
  session: AuthSession | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  login: () => void;
  logout: () => Promise<void>;
  switchAccount: (account: SavedAccount) => Promise<void>;
  isAuthenticated: boolean;
  theme: string;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  isLoading: true,
  isRefreshing: false,
  error: null,
  refresh: async () => {},
  login: () => {},
  logout: async () => {},
  switchAccount: async () => {},
  isAuthenticated: false,
  theme: 'light',
});

const SWITCH_LABEL = 'ssp_account_switch_label';

function notifyAccountChange() {
  try {
    const active = browserActiveAccount();
    if (localStorage.getItem(ACCOUNT_CHANGE_EVENT) !== active) {
      localStorage.setItem(ACCOUNT_CHANGE_EVENT, active);
    }
  } catch {
    // Other tabs also check the active cookie when they regain focus.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { session: sessionData, loading, refreshing, error, refresh } = useSession();
  const [switchLabel, setSwitchLabel] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const changing = useRef(false);

  useEffect(() => {
    const expected = currentDocumentAccount();
    notifyAccountChange();
    function checkAccount() {
      if (!changing.current && browserActiveAccount() !== expected) window.location.reload();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === ACCOUNT_CHANGE_EVENT) checkAccount();
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) changing.current = false;
      checkAccount();
    }
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', checkAccount);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', checkAccount);
    checkAccount();
    let transitionFrame: number | undefined;
    try {
      const pending = sessionStorage.getItem(SWITCH_LABEL);
      if (pending) {
        const { id, label } = JSON.parse(pending) as { id: string; label: string };
        transitionFrame = requestAnimationFrame(() => {
          try {
            sessionStorage.removeItem(SWITCH_LABEL);
          } catch {
            // The transition still works when storage is unavailable.
          }
          if (id === expected) setSwitchLabel(label);
        });
      }
    } catch {
      // The outgoing animation still works with browser storage disabled.
    }
    return () => {
      if (transitionFrame !== undefined) cancelAnimationFrame(transitionFrame);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', checkAccount);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', checkAccount);
    };
  }, []);

  // Derive AuthSession from the /api/session response
  const session = useMemo<AuthSession | null>(
    () =>
      sessionData
        ? {
            school: sessionData.school,
            userId: sessionData.userId,
            username: sessionData.username ?? sessionData.user.userName,
            name:
              [sessionData.user.firstName, sessionData.user.lastName].filter(Boolean).join(' ') ||
              undefined,
            theme: sessionData.theme ?? 'light',
            authType: browserSessionCookie('ssp_auth_type') === 'authv2' ? 'authv2' : 'classic',
          }
        : null,
    [sessionData]
  );

  // login() is a no-op — the browser already has the cookies set by the auth flow.
  // Callers should simply redirect to /dashboard after authentication succeeds.
  const login = useCallback(() => {
    notifyAccountChange();
    window.location.replace('/dashboard');
  }, []);

  const logout = useCallback(async () => {
    if (changing.current) return;
    changing.current = true;
    try {
      const response = await accountFetch('/api/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Could not sign out. Please try again.');
      notifyAccountChange();
      clearCache();
      window.location.replace('/login');
    } catch (error) {
      changing.current = false;
      throw error;
    }
  }, []);

  const switchAccount = useCallback(async (account: SavedAccount) => {
    if (changing.current) return;
    changing.current = true;
    const label = account.name || account.username;
    setSwitchLabel(label);
    setLeaving(true);
    try {
      const animation = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? Promise.resolve()
        : new Promise<void>((resolve) => window.setTimeout(resolve, 180));
      const response = await accountFetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: account.id }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Could not switch accounts. Please try again.');
      }
      try {
        sessionStorage.setItem(SWITCH_LABEL, JSON.stringify({ id: account.id, label }));
      } catch {
        // The dashboard will use its standard loading screen.
      }
      await animation;
      notifyAccountChange();
      window.location.replace('/dashboard');
    } catch (error) {
      changing.current = false;
      setLeaving(false);
      throw error;
    }
  }, []);

  useEffect(() => {
    if (session?.authType !== 'authv2') return;

    async function maybeRefresh() {
      const expiresAt = Number(browserSessionCookie('ssp_ss_token_expires'));
      if (!expiresAt) return;

      const secsLeft = expiresAt - Math.floor(Date.now() / 1000);
      if (secsLeft < 300) {
        try {
          const refreshed = await refreshSessionToken();
          if (!refreshed) {
            resetSession();
            router.replace('/login?session=expired');
            return;
          }
          await refresh();
        } catch {
          await refresh();
        }
      }
    }

    // Run immediately and then on an interval, catching any unexpected errors.
    maybeRefresh().catch((err) => console.error('[auth] maybeRefresh error:', err));
    const interval = setInterval(() => {
      maybeRefresh().catch((err) => console.error('[auth] maybeRefresh error:', err));
    }, 60 * 1000);

    return () => {
      clearInterval(interval);
    };
  }, [session?.authType, router, refresh]);

  const value = useMemo(
    () => ({
      session,
      isLoading: loading,
      isRefreshing: refreshing,
      error,
      refresh,
      login,
      logout,
      switchAccount,
      isAuthenticated: session !== null,
      theme: session?.theme ?? 'light',
    }),
    [session, loading, refreshing, error, refresh, login, logout, switchAccount]
  );

  return (
    <AuthContext.Provider value={value}>
      <div inert={leaving} className="contents">
        {children}
      </div>
      <AccountTransition label={switchLabel} covering={leaving || loading} />
    </AuthContext.Provider>
  );
}

export const useAuthContext = () => useContext(AuthContext);
export const useAuth = () => useContext(AuthContext);
