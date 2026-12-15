import React, { createContext, useContext, useEffect, useState } from 'react';
import { withViewTransition } from '../services/nativeUi';
import type { User } from '@supabase/supabase-js';
import { supabase, formatUsernameToEmail } from '../services/supabase';

export type UserRole = 'Administrador' | 'Gerente' | 'Vendedor';

export interface UserProfile {
  id: string;
  username: string;
  nome: string;
  regra: UserRole;
  created_at: string;
  canal?: string | null;
  gerente_id?: string | null;
  carteiras?: string[] | null;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Fetch the profile for a given user ID
  const fetchProfile = async (userId: string): Promise<UserProfile | null> => {
    console.log(`[AuthContext] fetchProfile started for userId: ${userId}`);
    try {
      const { data, error } = await supabase
        .from('perfis')
        .select('*')
        .eq('id', userId)
        .single();

      if (error) {
        console.error('[AuthContext] Error fetching profile:', error);
        return null;
      }
      console.log('[AuthContext] Profile fetched successfully:', data);
      return data as UserProfile;
    } catch (err) {
      console.error('[AuthContext] Unexpected error fetching profile:', err);
      return null;
    }
  };

  const refreshProfile = async () => {
    if (user) {
      const prof = await fetchProfile(user.id);
      setProfile(prof);
    }
  };

  useEffect(() => {
    let active = true;
    console.log('[AuthContext] Initializing auth provider...');

    // Safety timeout: if loading is still true after 5s, force it to false to prevent infinite hanging
    const safetyTimeout = setTimeout(() => {
      if (active && loading) {
        console.warn('[AuthContext] Initialization took longer than 5 seconds. Forcing loading to false.');
        setLoading(false);
      }
    }, 5000);

    // 1. Get initial session
    const getInitialSession = async () => {
      console.log('[AuthContext] Fetching initial session...');
      try {
        const { data: { session } } = await supabase.auth.getSession();
        console.log('[AuthContext] Initial session retrieved:', session ? `User ID: ${session.user.id}` : 'No session');
        
        if (active) {
          if (session) {
            setUser(session.user);
            const prof = await fetchProfile(session.user.id);
            setProfile(prof);
          } else {
            setUser(null);
            setProfile(null);
          }
        }
      } catch (err) {
        console.error('[AuthContext] Error getting initial session:', err);
      } finally {
        if (active) {
          console.log('[AuthContext] Finished getInitialSession, setting loading to false');
          setLoading(false);
        }
      }
    };

    getInitialSession();

    // 2. Listen for auth changes
    let subscription: any = null;
    try {
      console.log('[AuthContext] Setting up onAuthStateChange listener...');
      const res = supabase.auth.onAuthStateChange(
        async (event, session) => {
          console.log(`[AuthContext] onAuthStateChange event fired: ${event}`, session ? `User ID: ${session.user.id}` : 'No session');
          if (!active) return;
          
          try {
            setLoading(true);
            const prof = session ? await fetchProfile(session.user.id) : null;
            const commit = () => {
              setUser(session?.user ?? null);
              setProfile(prof);
              if (active) setLoading(false);
            };
            if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') withViewTransition(commit);
            else commit();
          } catch (err) {
            console.error('[AuthContext] Error in onAuthStateChange callback:', err);
            if (active) setLoading(false);
          }
        }
      );
      subscription = res.data?.subscription;
    } catch (err) {
      console.error('[AuthContext] Error registering onAuthStateChange listener:', err);
      if (active) {
        setLoading(false);
      }
    }

    return () => {
      console.log('[AuthContext] Cleaning up auth provider...');
      active = false;
      clearTimeout(safetyTimeout);
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, []);

  const signIn = async (username: string, password: string) => {
    try {
      setLoading(true);
      const email = formatUsernameToEmail(username);
      
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { error };
      }

      return { error: null };
    } catch (err) {
      return { error: err as Error };
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setLoading(false);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
