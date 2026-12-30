import { supabase, canaisDoPerfil, clienteDosCanais, getMatchingSubcanais, perfilTemCanal, uniqueCarteiras } from './supabase';

export interface PanelScope {
  regra?: string | null;
  canal?: string | null;
}

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function fetchPanelUsers(scope: PanelScope): Promise<any[]> {
  let query = supabase
    .from('perfis')
    .select('id, nome, username, regra, canal, gerente_id, carteiras');
  if (scope.regra === 'Gerente') {
    query = query.eq('regra', 'Vendedor');
  }
  const { data, error } = await query.order('nome');
  fail(error);
  const rows = data || [];
  return scope.regra === 'Gerente'
    ? rows.filter((user) => perfilTemCanal(scope.canal, user.canal))
    : rows;
}

export async function fetchPanelClientes(scope: PanelScope, searchVal?: string): Promise<any[]> {
  if (scope.regra === 'Gerente' && !scope.canal) return [];

  let query = supabase
    .from('clientes')
    .select('id, codigo_cliente, nome_cliente, canal, subcanal, zona, dia_visita, ativo, criado_por, criado_em, editado_por, editado_em');

  if (scope.regra === 'Gerente' && scope.canal) {
    const alternativas = Array.from(new Set(canaisDoPerfil(scope.canal).flatMap((canal) => [canal, ...getMatchingSubcanais(canal)])));
    const quoted = alternativas.map((item) => `"${item.replace(/"/g, '')}"`);
    query = query.or(quoted.flatMap((item) => [`canal.ilike.${item}`, `subcanal.ilike.${item}`]).join(','));
  }

  const term = searchVal?.trim() || '';
  if (term) {
    query = query.or(`nome_cliente.ilike.%${term}%,codigo_cliente.ilike.%${term}%,canal.ilike.%${term}%`);
  }

  const { data, error } = await query.order('nome_cliente').limit(term ? 100 : 1000);
  fail(error);
  const rows = data || [];
  return scope.regra === 'Gerente' ? rows.filter((client) => clienteDosCanais(client, scope.canal)) : rows;
}

export async function fetchPanelFamilias(): Promise<any[]> {
  const { data, error } = await supabase
    .from('familias')
    .select('id, nome, criado_por, criado_em')
    .order('nome');
  fail(error);
  return data || [];
}

export async function fetchPanelMarcas(): Promise<any[]> {
  const { data, error } = await supabase
    .from('marcas')
    .select('id, nome, eh_concorrente, criado_por, criado_em')
    .order('nome');
  fail(error);
  return data || [];
}

export async function fetchPanelProdutos(): Promise<any[]> {
  const { data, error } = await supabase
    .from('produtos')
    .select('id, nome, familia_id, marca_id, ativo, criado_por, criado_em, familias(nome), marcas(nome)')
    .order('nome');
  fail(error);
  return data || [];
}

export async function fetchPanelZonas() {
  const { data, error } = await supabase.rpc('listar_zonas');
  if (!error && Array.isArray(data)) {
    return uniqueCarteiras(data.map((row: string | { zona?: string; listar_zonas?: string }) =>
      typeof row === 'string' ? row : row.zona || row.listar_zonas
    ));
  }
  const fallback = await supabase.from('clientes').select('zona').not('zona', 'is', null).limit(5000);
  if (fallback.error) throw new Error(fallback.error.message);
  return uniqueCarteiras((fallback.data || []).map((row: { zona?: string | null }) => row.zona));
}

function dayBound(date: string, endOfDay: boolean) {
  if (!date) return null;
  const time = endOfDay ? 'T23:59:59.999' : 'T00:00:00';
  const parsed = new Date(`${date}${time}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export async function fetchPanelPesquisas(scope: PanelScope, startDate: string, endDate: string): Promise<any[]> {
  let query = supabase.from('pesquisas').select(`
    id, data_hora, latitude, longitude, gps_precisao, usuario_id, cliente_id,
    clientes (id, nome_cliente, codigo_cliente, canal, subcanal, zona),
    perfis:usuario_id (id, nome, username),
    pesquisa_itens (
      id, produto_id, estoque, unidade_medida, preco_unidade, preco_caixa_varejo, preco_caixa_atacado, observacao,
      produtos (id, nome, familia_id, familias:familia_id(nome), marca_id, marcas:marca_id(nome))
    )
  `);

  if (scope.regra === 'Gerente') {
    const { data: teamData, error: teamError } = await supabase
      .from('perfis')
      .select('id, canal')
      .eq('regra', 'Vendedor');
    if (teamError) throw new Error(teamError.message);
    const teamIds = (teamData || []).filter((user) => perfilTemCanal(scope.canal, user.canal)).map((user) => user.id);
    if (teamIds.length === 0) return [];
    query = query.in('usuario_id', teamIds);
  }

  const start = dayBound(startDate, false);
  const end = dayBound(endDate, true);
  if (start) query = query.gte('data_hora', start);
  if (end) query = query.lte('data_hora', end);

  const { data, error } = await query.order('data_hora', { ascending: false });
  fail(error);
  return data || [];
}
