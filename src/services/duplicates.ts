import { supabase } from './supabase';

function sameName(left?: string | null, right?: string | null) {
  const normalize = (value?: string | null) => (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return normalize(left) === normalize(right);
}

export function isDuplicateKey(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return error.code === '23505' || /duplicate key|unique constraint/i.test(error.message || '');
}

export async function findClienteRepetido(codigo: string, canal: string, ignoreId?: string) {
  const code = codigo.trim().toUpperCase();
  const { data, error } = await supabase
    .from('clientes')
    .select('id, codigo_cliente, canal, nome_cliente')
    .eq('codigo_cliente', code)
    .limit(50);
  if (error) throw error;
  return (data || []).find((row) => row.id !== ignoreId && sameName(row.canal, canal)) || null;
}

export async function findProdutoRepetido(nome: string, familiaId: string, marcaId: string, ignoreId?: string) {
  const { data, error } = await supabase
    .from('produtos')
    .select('id, nome')
    .eq('familia_id', familiaId)
    .eq('marca_id', marcaId);
  if (error) throw error;
  return (data || []).find((row) => row.id !== ignoreId && sameName(row.nome, nome)) || null;
}

export async function findUsuarioRepetido(username: string) {
  const login = username.trim().toLowerCase();
  const { data, error } = await supabase
    .from('perfis')
    .select('id, username, nome, regra')
    .eq('username', login)
    .limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

export async function findGerenteRepetido(username: string, nome: string, ignoreId?: string) {
  const login = username.trim().toLowerCase();
  const { data, error } = await supabase
    .from('perfis')
    .select('id, username, nome, regra')
    .eq('regra', 'Gerente')
    .eq('username', login)
    .limit(5);
  if (error) throw error;
  return (data || []).find((row) => row.id !== ignoreId && sameName(row.nome, nome)) || null;
}
