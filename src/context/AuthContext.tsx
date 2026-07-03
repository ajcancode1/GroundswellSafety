import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { User, Session } from '@supabase/supabase-js';

const SESSION_ID_KEY = 'groundswell_session_id';

function makeUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

type SignUpResult =
  | { ok: true; email: string; needsEmailConfirmation: boolean }
  | { ok: false; reason: 'existing_user' | 'profile_insert_failed' | 'auth_error'; message: string };

interface AuthState {
  user: User | null;
  session: Session | null;
  sessionId: string;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  session: null,
  sessionId: '',
  loading: true,
  signIn: async () => null,
  signUp: async () => ({
    ok: false,
    reason: 'auth_error',
    message: 'Auth is not ready.',
  }),
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function init() {
      let sid = await AsyncStorage.getItem(SESSION_ID_KEY);
      if (!sid) {
        sid = makeUUID();
        await AsyncStorage.setItem(SESSION_ID_KEY, sid);
      }
      setSessionId(sid);

      const { data: { session: s } } = await supabase.auth.getSession();
      setSession(s);
      setUser(s?.user ?? null);
      setLoading(false);
    }
    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setUser(s?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error?.message ?? null;
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<SignUpResult> => {
    const normalizedEmail = email.trim().toLowerCase();

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
    });

    if (error) {
      const message = error.message.toLowerCase();
      if (
        message.includes('already') ||
        message.includes('registered') ||
        message.includes('exists')
      ) {
        return {
          ok: false,
          reason: 'existing_user',
          message: 'An account already exists for this email. Please sign in instead.',
        };
      }

      return { ok: false, reason: 'auth_error', message: error.message };
    }

    const identities = data.user?.identities ?? [];
    if (data.user && identities.length === 0) {
      return {
        ok: false,
        reason: 'existing_user',
        message: 'An account already exists for this email. Please sign in instead.',
      };
    }

    if (!data.user) {
      return {
        ok: false,
        reason: 'auth_error',
        message: 'We could not create your account. Please try again.',
      };
    }

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert(
        { id: data.user.id, email: data.user.email ?? normalizedEmail },
        { onConflict: 'id' },
      )
      .select('id')
      .single();

    if (profileError) {
      return {
        ok: false,
        reason: 'profile_insert_failed',
        message: 'Your login was created, but your profile could not be saved. Please try again.',
      };
    }

    return {
      ok: true,
      email: normalizedEmail,
      needsEmailConfirmation: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ user, session, sessionId, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
