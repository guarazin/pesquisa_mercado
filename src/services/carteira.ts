import { getCatalog, saveCatalog, type PendingSurvey } from './offlineDb';
import { limitesDoMes } from './agenda';
import { supabase } from './supabase';

const PAGINA = 1000;

export interface ClienteCarteira {
  id: string;
  codigo_cliente: string;
  nome_cliente: string;
  canal: string;
  subcanal: string;
  zona?: string | null;
  dia_visita?: string | null;
  ativo: boolean;
}

export interface VisitaMes {
  usuario_id: string;
  cliente_id: string;
  data_hora: string;
}

export interface PrecoVisita {
  produto_id: string;
  produto: string;
  preco_unidade: number | null;
  preco_caixa_varejo: number | null;
  preco_caixa_atacado: number | null;
}

export interface VisitaResumo {
  cliente_id: string;
  nome: string;
  codigo: string;
  data_hora: string;
  itens: PrecoVisita[];
}

export interface ResumoMensal {
  /** Tamanho da carteira gravado naquele mês; null quando ainda não havia registro. */
  clientes: number | null;
  visitas: VisitaResumo[];
}

// O Supabase devolve no máximo 1000 linhas por consulta: busca página por página até acabar.
async function todasAsPaginas<T>(
  buscar: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await buscar(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    const pagina = (data || []) as T[];
    linhas.push(...pagina);
    if (pagina.length < PAGINA) return linhas;
  }
}

export async function buscarCarteira(carteiras: string[]): Promise<ClienteCarteira[]> {
  if (carteiras.length === 0) return [];
  return todasAsPaginas<ClienteCarteira>((de, ate) =>
    supabase
      .from('clientes')
      .select('*')
      .eq('ativo', true)
      .in('zona', carteiras)
      .order('nome_cliente')
      .order('id')
      .range(de, ate)
  );
}

export async function atualizarVisitasDoMes(usuarioId: string, mes: string): Promise<void> {
  const { inicio, fim } = limitesDoMes(mes);
  const visitas = await todasAsPaginas<VisitaMes>((de, ate) =>
    supabase
      .from('pesquisas')
      .select('usuario_id, cliente_id, data_hora')
      .eq('usuario_id', usuarioId)
      .gte('data_hora', inicio)
      .lt('data_hora', fim)
      .order('data_hora')
      .order('id')
      .range(de, ate)
  );
  await saveCatalog('visitasMes', visitas);
}

/** Guarda quantos clientes o vendedor tinha no mês, para o Resumo Mês dos meses passados. */
export async function registrarCarteiraDoMes(usuarioId: string, mes: string, clientes: number): Promise<void> {
  const chave = 'app_carteira_mensal';
  const marca = `${usuarioId}|${mes}|${clientes}`;
  if (localStorage.getItem(chave) === marca) return;
  const { error } = await supabase.from('carteira_mensal').upsert({
    usuario_id: usuarioId,
    mes: `${mes}-01`,
    clientes,
    atualizado_em: new Date().toISOString(),
  });
  if (!error) localStorage.setItem(chave, marca);
}

function preco(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const numero = Number(value);
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

interface LinhaResumo {
  cliente_id: string;
  data_hora: string;
  clientes: { nome_cliente: string; codigo_cliente: string } | null;
  pesquisa_itens: Array<{
    produto_id: string;
    preco_unidade: unknown;
    preco_caixa_varejo: unknown;
    preco_caixa_atacado: unknown;
    produtos: { nome: string } | null;
  }> | null;
}

/** Busca o mês na internet e guarda no aparelho; sem internet, usa o último resultado guardado. */
export async function buscarResumoDoMes(usuarioId: string, mes: string): Promise<ResumoMensal> {
  const chave = `resumo:${usuarioId}:${mes}` as const;
  try {
    const { inicio, fim } = limitesDoMes(mes);
    const [linhas, registro] = await Promise.all([
      todasAsPaginas<LinhaResumo>((de, ate) =>
        supabase
          .from('pesquisas')
          .select(`
            cliente_id, data_hora,
            clientes (nome_cliente, codigo_cliente),
            pesquisa_itens (produto_id, preco_unidade, preco_caixa_varejo, preco_caixa_atacado, produtos (nome))
          `)
          .eq('usuario_id', usuarioId)
          .gte('data_hora', inicio)
          .lt('data_hora', fim)
          .order('data_hora')
          .order('id')
          .range(de, ate)
      ),
      supabase.from('carteira_mensal').select('clientes').eq('usuario_id', usuarioId).eq('mes', `${mes}-01`).maybeSingle(),
    ]);
    if (registro.error) throw new Error(registro.error.message);

    const resumo: ResumoMensal = {
      clientes: registro.data?.clientes ?? null,
      visitas: linhas.map((linha) => ({
        cliente_id: linha.cliente_id,
        nome: linha.clientes?.nome_cliente || 'Cliente sem nome',
        codigo: linha.clientes?.codigo_cliente || '',
        data_hora: linha.data_hora,
        itens: (linha.pesquisa_itens || []).map((item) => ({
          produto_id: item.produto_id,
          produto: item.produtos?.nome || 'Produto',
          preco_unidade: preco(item.preco_unidade),
          preco_caixa_varejo: preco(item.preco_caixa_varejo),
          preco_caixa_atacado: preco(item.preco_caixa_atacado),
        })),
      })),
    };
    await saveCatalog(chave, [resumo]);
    return resumo;
  } catch (error) {
    const guardado = await getCatalog<ResumoMensal>(chave);
    if (guardado?.[0]) return guardado[0];
    throw error;
  }
}

/** Pesquisas ainda na fila do aparelho também contam no resumo. */
export function visitasPendentes(pendentes: PendingSurvey[], usuarioId: string, mes: string): VisitaResumo[] {
  const { inicio, fim } = limitesDoMes(mes);
  return pendentes
    .filter((item) => item.usuario_id === usuarioId && item.data_hora >= inicio && item.data_hora < fim)
    .map((item) => ({
      cliente_id: item.cliente_id,
      nome: item.cliente_nome || 'Cliente sem nome',
      codigo: item.cliente_codigo || '',
      data_hora: item.data_hora,
      itens: item.itens.map((produto) => ({
        produto_id: produto.produto_id,
        produto: produto.produto_nome || 'Produto',
        preco_unidade: preco(produto.preco_unidade),
        preco_caixa_varejo: preco(produto.preco_caixa_varejo),
        preco_caixa_atacado: preco(produto.preco_caixa_atacado),
      })),
    }));
}
