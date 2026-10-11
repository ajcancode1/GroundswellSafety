import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { deleteAccount as deleteAccountRequest, getMyProfile, Profile } from '../lib/supabaseService';
import { getBlockedUserIds } from '../lib/moderation';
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
  deleteAccount: () => Promise<{ success: boolean; error?: string }>;
  // IDs of users the current user has blocked — used to hide their chat
  // messages, community content, and reports app-wide. Empty when signed out.
  blockedUserIds: Set<string>;
  refreshBlockedUsers: () => Promise<void>;
  // The current user's own row from public.profiles (currently just their
  // username, if any). Null when signed out, not yet loaded, or the last
  // fetch failed — never includes email, which always comes from `user.email`
  // (the Supabase Auth object), not from this table.
  profile: Profile | null;
  profileLoading: boolean;
  // True only when the most recent profile fetch genuinely failed (network/
  // Supabase error) — distinct from "loaded successfully, no username set".
  // Callers (e.g. ChooseUsernameModal) must treat this the same as loading:
  // never infer "no username" from a failed request.
  profileLoadFailed: boolean;
  refreshProfile: () => Promise<void>;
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
  deleteAccount: async () => ({ success: false, error: 'Auth is not ready.' }),
  blockedUserIds: new Set(),
  refreshBlockedUsers: async () => {},
  profile: null,
  profileLoading: false,
  profileLoadFailed: false,
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);

  useEffect(() => {
    async function init() {
      // A storage or session-restore failure must still land in a usable,
      // signed-out screen rather than an infinite loading state.
      try {
        let sid: string | null = null;
        try {
          sid = await AsyncStorage.getItem(SESSION_ID_KEY);
        } catch (e) {
          if (__DEV__) console.warn('[AuthContext] Failed to read session id from storage', e);
        }
        if (!sid) {
          sid = makeUUID();
          try {
            await AsyncStorage.setItem(SESSION_ID_KEY, sid);
          } catch (e) {
            if (__DEV__) console.warn('[AuthContext] Failed to persist session id', e);
          }
        }
        setSessionId(sid);

        try {
          const { data: { session: s } } = await supabase.auth.getSession();
          setSession(s);
          setUser(s?.user ?? null);
        } catch (e) {
          if (__DEV__) console.warn('[AuthContext] Failed to restore Supabase session — continuing signed out', e);
          setSession(null);
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    }
    init();

    let subscription: { unsubscribe: () => void } | null = null;
    try {
      subscription = supabase.auth.onAuthStateChange((_e, s) => {
        setSession(s);
        setUser(s?.user ?? null);
      }).data.subscription;
    } catch (e) {
      if (__DEV__) console.warn('[AuthContext] Failed to subscribe to auth state changes', e);
    }
    return () => subscription?.unsubscribe();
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

    return {
      ok: true,
      email: normalizedEmail,
      needsEmailConfirmation: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const refreshBlockedUsers = useCallback(async () => {
    const ids = await getBlockedUserIds(user?.id ?? null);
    setBlockedUserIds(ids);
  }, [user?.id]);

  // Refetch whenever the signed-in user changes — including sign-out, which
  // must clear the set rather than leave the previous user's blocks applied.
  useEffect(() => {
    if (!user) {
      setBlockedUserIds(new Set());
      return;
    }
    getBlockedUserIds(user.id).then(setBlockedUserIds);
  }, [user]);

  const refreshProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      setProfileLoadFailed(false);
      return;
    }
    const p = await getMyProfile(user.id);
    if (p) {
      setProfile(p);
      setProfileLoadFailed(false);
    } else {
      // A genuine fetch failure — keep whatever profile was last successfully
      // loaded instead of clobbering it with null. Without this, a transient
      // network error on a refresh could make an existing username look like
      // "no username" to callers such as ChooseUsernameModal.
      setProfileLoadFailed(true);
    }
  }, [user?.id]);

  // Refetch whenever the signed-in user changes — including sign-out, which
  // must clear the profile rather than leave the previous user's data applied.
  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      setProfileLoadFailed(false);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    setProfileLoadFailed(false);
    getMyProfile(user.id).then((p) => {
      if (cancelled) return;
      if (p) {
        setProfile(p);
        setProfileLoadFailed(false);
      } else {
        setProfileLoadFailed(true);
      }
      setProfileLoading(false);
    });
    return () => { cancelled = true; };
  }, [user]);

  // Server confirmation (the Edge Function's success response) is the only
  // trigger for clearing the local session — a failure leaves the user signed
  // in exactly as before, with nothing cleared. The device sessionId and
  // onboarding flag are intentionally left alone — neither is tied to the
  // now-deleted account.
  const deleteAccount = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    const result = await deleteAccountRequest();
    if (result.success) {
      // scope: 'local' clears the stored session on this device without
      // calling Supabase to revoke it server-side — the Auth user (and thus
      // that revoke call) no longer exists at this point, so a 'global'
      // sign-out could fail here. Local clearing must not depend on that
      // network call succeeding, so it's also wrapped defensively and the
      // in-memory state is cleared directly rather than relying solely on
      // onAuthStateChange to fire for a user that's already gone.
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch (e) {
        if (__DEV__) console.warn('[AuthContext] Local sign-out after account deletion failed', e);
      } finally {
        setSession(null);
        setUser(null);
      }
    }
    return result;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user, session, sessionId, loading, signIn, signUp, signOut, deleteAccount,
        blockedUserIds, refreshBlockedUsers,
        profile, profileLoading, profileLoadFailed, refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
