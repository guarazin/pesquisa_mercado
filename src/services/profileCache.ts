import type { UserProfile } from '../context/AuthContext';

const CACHE_KEY = 'guaracamp-perfil';

// Id de quem tem sessão salva neste aparelho, lido direto do armazenamento do Supabase.
const storedUserId = (): string | null => {
  try {
    const key = Object.keys(localStorage).find((name) => /^sb-.+-auth-token$/.test(name));
    if (!key) return null;
    return JSON.parse(localStorage.getItem(key) || 'null')?.user?.id ?? null;
  } catch {
    return null;
  }
};

// Serve só para desenhar a tela na hora. Quem decide o acesso aos dados é o Supabase.
export const readCachedProfile = (): UserProfile | null => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as UserProfile | null;
    return cached?.id && cached.id === storedUserId() ? cached : null;
  } catch {
    return null;
  }
};

export const writeCachedProfile = (profile: UserProfile | null) => {
  try {
    if (profile) localStorage.setItem(CACHE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // Sem espaço: a próxima abertura só volta a esperar a rede.
  }
};
