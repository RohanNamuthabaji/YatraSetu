import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api';

export type Role = 'USER' | 'TEMPLE_ADMIN' | 'SUPER_ADMIN';
export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  phone: string | null;
  home_country: string | null;
  preferred_language: string;
  travel_types: string[];
  accessibility_needs: string[];
  dietary: string | null;
  phrase_language: string;
  notify_email: boolean;
  assigned_temples: { id: number; name: string; slug: string }[];
}

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: { fullName: string; email: string; password: string; homeCountry?: string; travelTypes?: string[] }) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const r = await api<{ user: User }>('/auth/me');
      setUser(r.user);
    } catch (e: any) {
      if (e?.status === 401) tokenStore.set(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.set(null);
      setUser(null);
    });
    refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      setUser,
      refresh,
      async login(email, password) {
        const r = await api<{ token: string; user: User }>('/auth/login', { body: { email, password } });
        tokenStore.set(r.token);
        setUser(r.user);
        return r.user;
      },
      async register(data) {
        const r = await api<{ token: string; user: User }>('/auth/register', { body: data });
        tokenStore.set(r.token);
        setUser(r.user);
        return r.user;
      },
      async logout() {
        try {
          await api('/auth/logout', { method: 'POST' });
        } catch {
          /* token may already be invalid */
        }
        tokenStore.set(null);
        setUser(null);
      },
    }),
    [user, loading, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
