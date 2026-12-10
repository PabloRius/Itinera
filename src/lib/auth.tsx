import type { Session } from '@supabase/supabase-js';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { isSupabaseConfigured, supabase } from '@/lib/supabase/client';

type AuthState = {
  /** 'demo' cuando no hay Supabase configurado: la app funciona sin cuenta. */
  mode: 'supabase' | 'demo';
  loading: boolean;
  session: Session | null;
  /** Envía un código de 6 dígitos al correo. Solo para cuentas ya invitadas. */
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    mode: isSupabaseConfigured ? 'supabase' : 'demo',
    loading,
    session,
    async sendCode(email) {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        // Solo entra quien ha sido invitado: nadie puede crearse una cuenta por su cuenta.
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
    },
    async verifyCode(email, code) {
      if (!supabase) return;
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code.trim(),
        type: 'email',
      });
      if (error) throw error;
    },
    async signOut() {
      await supabase?.auth.signOut();
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth fuera de AuthProvider');
  return ctx;
}
