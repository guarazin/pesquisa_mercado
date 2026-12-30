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

export const normalizeCarteira = (value: string | null | undefined): string => {
  return (value || '').trim().replace(/\s+/g, ' ');
};

export const uniqueCarteiras = (values: Array<string | null | undefined>): string[] => {
  const seen = new Map<string, string>();
  for (const value of values) {
    const clean = normalizeCarteira(value);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
};

export const zonaPermitida = (
  zona: string | null | undefined,
  carteiras: string[] | null | undefined
): boolean => {
  const allowed = new Set((carteiras || []).map((item) => normalizeCarteira(item).toLowerCase()).filter(Boolean));
  if (allowed.size === 0) return false;
  return allowed.has(normalizeCarteira(zona).toLowerCase());
};

export const canaisDoPerfil = (canal?: string | null): string[] => {
  const seen = new Set<string>();
  const canais: string[] = [];
  for (const parte of (canal || '').split(',')) {
    const clean = parte.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    canais.push(clean);
  }
  return canais;
};

export const juntarCanais = (canais: string[]): string => {
  const escolhidos = canaisDoPerfil(canais.join(','));
  return SELLER_CHANNELS.filter((canal) => escolhidos.some((item) => mesmoCanal(item, canal))).join(', ');
};

export const perfilTemCanal = (canaisSalvos?: string | null, canal?: string | null): boolean => {
  if (!canal) return false;
  return canaisDoPerfil(canaisSalvos).some((item) => mesmoCanal(item, canal));
};

export const mesmoCanal = (left?: string | null, right?: string | null): boolean => {
  const a = (left || '').trim().toLowerCase();
  const b = (right || '').trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const group = new Set(getMatchingSubcanais(left || '').map((item) => item.trim().toLowerCase()));
  group.add(a);
  return group.has(b);
};

export const clienteDoCanal = (
  client: { canal?: string | null; subcanal?: string | null },
  canal?: string | null
): boolean => {
  if (!canal) return false;
  return mesmoCanal(client.canal, canal) || mesmoCanal(client.subcanal, canal);
};

export const clienteDosCanais = (
  client: { canal?: string | null; subcanal?: string | null },
  canaisSalvos?: string | null
): boolean => canaisDoPerfil(canaisSalvos).some((canal) => clienteDoCanal(client, canal));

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
