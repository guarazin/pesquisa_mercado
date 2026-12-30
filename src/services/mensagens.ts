import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';

export const LIMITE_TEXTO = 2000;
const STORAGE_KEY = 'app_mensagens';
const INTERVALO = 60_000;

export interface Mensagem {
  id: string;
  remetente_id: string | null;
  remetente_nome: string;
  remetente_regra: string;
  destinatario_id: string | null;
  destinatario_nome: string;
  texto: string;
  resposta_a: string | null;
  envio_id: string | null;
  envio_para: string | null;
  criada_em: string;
  lida_em: string | null;
}

export interface Contato {
  id: string;
  nome: string;
  regra: string;
  canal: string | null;
}

interface Guardado {
  usuarioId: string;
  mensagens: Mensagem[];
  /** Lidas sem internet, esperando para avisar o servidor. */
  lidas: Record<string, string>;
}

function lerGuardado(usuarioId?: string): Guardado {
  const vazio: Guardado = { usuarioId: usuarioId || '', mensagens: [], lidas: {} };
  if (!usuarioId) return vazio;
  try {
    const dados = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Guardado | null;
    if (!dados || dados.usuarioId !== usuarioId || !Array.isArray(dados.mensagens)) return vazio;
    return { usuarioId, mensagens: dados.mensagens, lidas: dados.lidas || {} };
  } catch {
    return vazio;
  }
}

function guardar(dados: Guardado) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
  } catch {
    // Sem espaço no aparelho: as mensagens seguem valendo na memória.
  }
}

export async function buscarContatos(meuId: string): Promise<Contato[]> {
  const { data, error } = await supabase.from('perfis').select('id, nome, regra, canal').neq('id', meuId).order('nome');
  if (error) throw new Error(error.message);
  return data || [];
}

export type CaixaMensagens = ReturnType<typeof useMensagens>;

export function useMensagens(usuarioId?: string) {
  const [dados, setDados] = useState<Guardado>(() => lerGuardado(usuarioId));
  const [carregou, setCarregou] = useState(false);
  const [erro, setErro] = useState(false);
  const dadosRef = useRef(dados);

  const aplicar = useCallback((proximo: Guardado) => {
    dadosRef.current = proximo;
    guardar(proximo);
    setDados(proximo);
  }, []);

  const enviarLidas = useCallback(async () => {
    for (const [id, lidaEm] of Object.entries(dadosRef.current.lidas)) {
      const { error } = await supabase.from('mensagens').update({ lida_em: lidaEm }).eq('id', id);
      if (error) return;
      const lidas = { ...dadosRef.current.lidas };
      delete lidas[id];
      aplicar({ ...dadosRef.current, lidas });
    }
  }, [aplicar]);

  const atualizar = useCallback(async () => {
    if (!usuarioId) return;
    try {
      await enviarLidas();
      const { data, error } = await supabase
        .from('mensagens')
        .select('id, remetente_id, remetente_nome, remetente_regra, destinatario_id, destinatario_nome, texto, resposta_a, envio_id, envio_para, criada_em, lida_em')
        .or(`remetente_id.eq.${usuarioId},destinatario_id.eq.${usuarioId}`)
        .order('criada_em', { ascending: false })
        .limit(1000);
      if (error) throw error;
      if (dadosRef.current.usuarioId !== usuarioId) return;
      const { lidas } = dadosRef.current;
      const mensagens = (data as Mensagem[]).map((item) =>
        item.lida_em || !lidas[item.id] ? item : { ...item, lida_em: lidas[item.id] }
      );
      setErro(false);
      if (JSON.stringify(mensagens) !== JSON.stringify(dadosRef.current.mensagens)) {
        aplicar({ ...dadosRef.current, mensagens });
      }
    } catch (error) {
      console.warn('Mensagens não atualizadas agora:', error);
      setErro(true);
    } finally {
      setCarregou(true);
    }
  }, [usuarioId, aplicar, enviarLidas]);

  useEffect(() => {
    if (!usuarioId) return;
    const inicial = lerGuardado(usuarioId);
    dadosRef.current = inicial;
    setDados(inicial);
    void atualizar();

    const conferir = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void atualizar();
    };
    const timer = window.setInterval(conferir, INTERVALO);
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('online', conferir);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('online', conferir);
    };
  }, [usuarioId, atualizar]);

  const marcarLida = useCallback((id: string) => {
    const atual = dadosRef.current;
    const mensagem = atual.mensagens.find((item) => item.id === id);
    if (!mensagem || mensagem.lida_em || mensagem.destinatario_id !== atual.usuarioId) return;
    const agora = new Date().toISOString();
    aplicar({
      ...atual,
      mensagens: atual.mensagens.map((item) => (item.id === id ? { ...item, lida_em: agora } : item)),
      lidas: { ...atual.lidas, [id]: agora },
    });
    void enviarLidas();
  }, [aplicar, enviarLidas]);

  const enviar = useCallback(async (destinatarioId: string, texto: string, respostaA?: string | null) => {
    const { error } = await supabase.from('mensagens').insert({
      destinatario_id: destinatarioId,
      texto: texto.trim(),
      resposta_a: respostaA || null,
    });
    if (error) throw new Error(error.message);
    void atualizar();
  }, [atualizar]);

  const enviarVarios = useCallback(async (destinatarioIds: string[], texto: string, para: string) => {
    const ids = Array.from(new Set(destinatarioIds));
    if (ids.length === 0) throw new Error('Nenhum destinatário.');
    const envioId = ids.length > 1 ? crypto.randomUUID() : null;
    const { error } = await supabase.from('mensagens').insert(ids.map((destinatarioId) => ({
      destinatario_id: destinatarioId,
      texto: texto.trim(),
      resposta_a: null,
      envio_id: envioId,
      envio_para: envioId ? para : null,
    })));
    if (error) throw new Error(error.message);
    void atualizar();
  }, [atualizar]);

  return useMemo(() => {
    const recebidas = dados.mensagens.filter((item) => item.destinatario_id === usuarioId);
    return {
      todas: dados.mensagens,
      recebidas,
      enviadas: dados.mensagens.filter((item) => item.remetente_id === usuarioId),
      naoLidas: recebidas.filter((item) => !item.lida_em),
      carregou,
      erro,
      atualizar,
      marcarLida,
      enviar,
      enviarVarios,
    };
  }, [dados, usuarioId, carregou, erro, atualizar, marcarLida, enviar, enviarVarios]);
}
