import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder-project.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder';

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  console.warn(
    'Supabase environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) are missing. ' +
    'Please configure them in a .env file.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Converts a simple custom username (e.g. "vendedor01")
 * into a unique mock email address compatible with Supabase Auth.
 */
export const formatUsernameToEmail = (username: string): string => {
  const cleanUsername = username.trim().toLowerCase();
  // Standardize with a dedicated domain
  return `${cleanUsername}@pesquisa.guaracamp.pwa`;
};

export const SELLER_CHANNELS = ['Oeste', 'Oeste 2', 'Baixada', 'Autosserviço', 'Parceiro', 'Balcão'];

export const getMatchingSubcanais = (sellerCanal: string): string[] => {
  if (!sellerCanal) return [];
  const clean = sellerCanal.trim().toLowerCase();
  switch (clean) {
    case 'oeste':
      return ['Oeste', 'oeste'];
    case 'oeste 2':
    case 'oeste ii':
      return ['Oeste 2', 'Oeste II', 'Oeste II.', 'Oeste 2.', 'oeste 2', 'oeste ii'];
    case 'baixada':
      return ['Baixada', 'baixada'];
    case 'autosserviço':
    case 'autosservico':
    case 'as':
      return ['Autosserviço', 'Autosservico', 'AS', 'as', 'autosserviço', 'autosservico'];
    case 'parceiro':
    case 'parceiros':
      return ['Parceiro', 'Parceiros', 'parceiro', 'parceiros'];
    case 'balcão':
    case 'balcao':
      return ['Balcão', 'Balcao', 'balcão', 'balcao'];
    default:
      return [sellerCanal];
  }
};
