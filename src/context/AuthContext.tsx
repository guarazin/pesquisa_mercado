import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { withViewTransition } from '../services/nativeUi';
import type { User } from '@supabase/supabase-js';
import { readCachedProfile, writeCachedProfile } from '../services/profileCache';
import { clearScreen } from '../services/screenMemory';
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

type ProfileResult =
  | { status: 'ok'; profile: UserProfile }
  | { status: 'missing' }
  | { status: 'failed' };

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const fetchProfile = async (userId: string): Promise<ProfileResult> => {
  try {
    const { data, error } = await supabase
      .from('perfis')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('[AuthContext] Error fetching profile:', error);
      return { status: 'failed' };
    }
    return data ? { status: 'ok', profile: data as UserProfile } : { status: 'missing' };
  } catch (err) {
    console.error('[AuthContext] Unexpected error fetching profile:', err);
    return { status: 'failed' };
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(readCachedProfile);
  const [loading, setLoading] = useState<boolean>(() => !profile);
  const profileRef = useRef<UserProfile | null>(profile);
  const freshUserIdRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  const applyProfile = (next: UserProfile | null) => {
    writeCachedProfile(next);
    // Perfil igual não troca de referência: a tela aberta não é redesenhada à toa.
    if (JSON.stringify(next) === JSON.stringify(profileRef.current)) return;
    const openingOrClosing = Boolean(next) !== Boolean(profileRef.current);
    profileRef.current = next;
    if (openingOrClosing) withViewTransition(() => setProfile(next));
    else setProfile(next);
  };

  const loadProfile = (userId: string): Promise<void> => {
    if (inFlightRef.current?.userId === userId) return inFlightRef.current.promise;

    const promise = fetchProfile(userId).then((result) => {
      // Saiu ou trocou de usuário enquanto a resposta vinha.
      if (inFlightRef.current?.userId !== userId) return;
      inFlightRef.current = null;
      if (result.status === 'ok') {
        freshUserIdRef.current = userId;
        applyProfile(result.profile);
      } else if (result.status === 'missing') {
        applyProfile(null);
      }
      // 'failed' (sem internet): segue com o perfil guardado no aparelho.
      setLoading(false);
    });
    inFlightRef.current = { userId, promise };
    return promise;
  };

  const closeSession = () => {
    inFlightRef.current = null;
    freshUserIdRef.current = null;
    setUser(null);
    applyProfile(null);
    setLoading(false);
  };

  const refreshProfile = async () => {
    if (user) await loadProfile(user.id);
  };

  useEffect(() => {
    let active = true;

    // Rede muito lenta e nenhum perfil guardado: libera a tela de login.
    const safetyTimeout = setTimeout(() => {
      if (active) setLoading(false);
    }, 12000);

    // Este callback não pode esperar consultas: o Supabase só termina de abrir a sessão
    // depois que ele retorna, e a consulta só sai depois que a sessão abre.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session?.user) {
        const userId = session.user.id;
        setUser(session.user);
        // Ao minimizar ou trocar de janela o Supabase reemite SIGNED_IN.
        if (freshUserIdRef.current === userId) return;
        if (profileRef.current && profileRef.current.id !== userId) applyProfile(null);
        setTimeout(() => {
          if (active) void loadProfile(userId);
        }, 0);
        return;
      }

      // Sem internet a sessão vencida não renova, mas continua salva no aparelho.
      if (event !== 'SIGNED_OUT' && readCachedProfile()) {
        setLoading(false);
        return;
      }
      closeSession();
    });

    return () => {
      active = false;
      clearTimeout(safetyTimeout);
      data.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (username: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: formatUsernameToEmail(username),
        password,
      });
      if (error) return { error };

      await loadProfile(data.user.id);
      if (!profileRef.current) {
        return { error: new Error('não foi possível carregar o seu perfil. Tente de novo.') };
      }
      return { error: null };
    } catch (err) {
      return { error: err as Error };
    }
  };

  const signOut = async () => {
    clearScreen();
    await supabase.auth.signOut();
    closeSession();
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
