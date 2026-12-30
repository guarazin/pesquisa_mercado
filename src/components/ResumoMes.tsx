import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { limitesDoMes, mesDe, nomeDoMes, porcento, somarMes } from '../services/agenda';
import { buscarResumoDoMes, visitasPendentes, type PrecoVisita, type ResumoMensal } from '../services/carteira';
import type { PendingSurvey } from '../services/offlineDb';
import { semAcento } from '../services/texto';
import { SkeletonList } from './SkeletonList';
import { TelaTopo } from './TelaTopo';

type TipoPreco = 'preco_unidade' | 'preco_caixa_varejo' | 'preco_caixa_atacado';

const TIPOS: Array<{ id: TipoPreco; nome: string }> = [
  { id: 'preco_unidade', nome: 'Unidade' },
  { id: 'preco_caixa_varejo', nome: 'Cx. varejo' },
  { id: 'preco_caixa_atacado', nome: 'Cx. atacado' },
];

interface ResumoMesProps {
  usuarioId: string;
  carteiraAtual: number;
  pendentes: PendingSurvey[];
  onVoltar: () => void;
}

interface LinhaCliente {
  id: string;
  nome: string;
  codigo: string;
}

const Ranking: React.FC<{ titulo: string; linhas: Array<LinhaCliente & { valor: string }>; vazio: string }> = ({ titulo, linhas, vazio }) => (
  <section className="card ranking">
    <h4>{titulo}</h4>
    {linhas.length === 0 ? (
      <p className="text-sm text-secondary">{vazio}</p>
    ) : (
      <ol>
        {linhas.map((item) => (
          <li key={item.id}>
            <span>
              <strong>{item.nome}</strong>
              <small>Cód: {item.codigo}</small>
            </span>
            <b>{item.valor}</b>
          </li>
        ))}
      </ol>
    )}
  </section>
);

export const ResumoMes: React.FC<ResumoMesProps> = ({ usuarioId, carteiraAtual, pendentes, onVoltar }) => {
  const mesAtual = mesDe(new Date());
  const [mes, setMes] = useState(mesAtual);
  const [resposta, setResposta] = useState<{ mes: string; resumo: ResumoMensal | null } | null>(null);
  const [busca, setBusca] = useState('');
  const [produtoEscolhido, setProdutoEscolhido] = useState('');
  const [tipo, setTipo] = useState<TipoPreco>('preco_unidade');

  useEffect(() => {
    let ativo = true;
    buscarResumoDoMes(usuarioId, mes)
      .then((resumo) => { if (ativo) setResposta({ mes, resumo }); })
      .catch((error) => {
        console.error('Erro ao carregar o resumo do mês:', error);
        if (ativo) setResposta({ mes, resumo: null });
      });
    return () => { ativo = false; };
  }, [usuarioId, mes, pendentes.length]);

  const carregando = resposta?.mes !== mes;
  const resumo = carregando ? null : resposta?.resumo ?? null;

  const visitas = useMemo(() => {
    const { inicio, fim } = limitesDoMes(mes);
    const de = Date.parse(inicio);
    const ate = Date.parse(fim);
    return [...(resumo?.visitas ?? []), ...visitasPendentes(pendentes, usuarioId, mes)]
      .filter((item) => Date.parse(item.data_hora) >= de && Date.parse(item.data_hora) < ate)
      .sort((a, b) => Date.parse(a.data_hora) - Date.parse(b.data_hora));
  }, [resumo, pendentes, usuarioId, mes]);

  const atendidos = useMemo(() => new Set(visitas.map((item) => item.cliente_id)).size, [visitas]);
  const semRegistro = mes !== mesAtual && resumo !== null && resumo.clientes === null;
  const totalCarteira = mes === mesAtual ? carteiraAtual : resumo?.clientes ?? carteiraAtual;

  const termo = semAcento(busca.trim());
  const filtradas = useMemo(
    () => termo ? visitas.filter((item) => semAcento(item.nome).includes(termo) || semAcento(item.codigo).includes(termo)) : visitas,
    [visitas, termo]
  );

  const maisVisitados = useMemo(() => {
    const porCliente = new Map<string, LinhaCliente & { visitas: number }>();
    for (const item of filtradas) {
      const atual = porCliente.get(item.cliente_id);
      if (atual) atual.visitas += 1;
      else porCliente.set(item.cliente_id, { id: item.cliente_id, nome: item.nome, codigo: item.codigo, visitas: 1 });
    }
    return Array.from(porCliente.values())
      .sort((a, b) => b.visitas - a.visitas || a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, 10)
      .map((item) => ({ ...item, valor: `${item.visitas} ${item.visitas === 1 ? 'visita' : 'visitas'}` }));
  }, [filtradas]);

  // Produtos com mais clientes primeiro: o ranking já abre com o mais representativo.
  const produtos = useMemo(() => {
    const porProduto = new Map<string, { id: string; nome: string; clientes: Set<string> }>();
    for (const visita of visitas) {
      for (const item of visita.itens) {
        const atual = porProduto.get(item.produto_id) ?? { id: item.produto_id, nome: item.produto, clientes: new Set<string>() };
        atual.clientes.add(visita.cliente_id);
        porProduto.set(item.produto_id, atual);
      }
    }
    return Array.from(porProduto.values()).sort((a, b) => b.clientes.size - a.clientes.size || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [visitas]);
  const produtoId = produtos.some((item) => item.id === produtoEscolhido) ? produtoEscolhido : produtos[0]?.id ?? '';

  const { baratos, caros } = useMemo(() => {
    // Vale o último preço que o cliente praticou no mês (as visitas estão em ordem de data).
    const ultimo = new Map<string, LinhaCliente & { preco: number }>();
    for (const visita of filtradas) {
      for (const item of visita.itens as PrecoVisita[]) {
        const preco = item.produto_id === produtoId ? item[tipo] : null;
        if (preco !== null) ultimo.set(visita.cliente_id, { id: visita.cliente_id, nome: visita.nome, codigo: visita.codigo, preco });
      }
    }
    const linhas = Array.from(ultimo.values())
      .sort((a, b) => a.preco - b.preco || a.nome.localeCompare(b.nome, 'pt-BR'))
      .map((item) => ({ ...item, valor: item.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }));
    return { baratos: linhas.slice(0, 5), caros: linhas.slice(-5).reverse() };
  }, [filtradas, produtoId, tipo]);

  return (
    <div>
      <TelaTopo titulo="Resumo Mês" onVoltar={onVoltar} />

      <div className="mes-seletor">
        <button type="button" className="icon-action" onClick={() => setMes(somarMes(mes, -1))} aria-label="Mês anterior">
          <ChevronLeft size={22} />
        </button>
        <label>
          <span>{nomeDoMes(mes, true)}</span>
          <input
            type="month"
            value={mes}
            max={mesAtual}
            aria-label="Escolher mês"
            onClick={(event) => event.currentTarget.showPicker?.()}
            onChange={(event) => {
              const escolhido = event.target.value;
              if (/^\d{4}-\d{2}$/.test(escolhido) && escolhido <= mesAtual) setMes(escolhido);
            }}
          />
        </label>
        <button type="button" className="icon-action" onClick={() => setMes(somarMes(mes, 1))} disabled={mes >= mesAtual} aria-label="Próximo mês">
          <ChevronRight size={22} />
        </button>
      </div>

      {carregando ? (
        <SkeletonList rows={4} height={92} />
      ) : !resumo && visitas.length === 0 ? (
        <p className="tela-vazia">Não foi possível carregar este mês. Confira a internet e tente de novo.</p>
      ) : (
        <>
          <div className="kpis">
            <div><strong>{totalCarteira}</strong><span>clientes</span></div>
            <div><strong>{atendidos}</strong><span>atendidos</span></div>
            <div><strong>{porcento(atendidos, totalCarteira)}%</strong><span>da carteira</span></div>
          </div>
          {semRegistro && (
            <p className="notice">A carteira de {nomeDoMes(mes, true)} não foi registrada na época. O total usa a carteira de hoje.</p>
          )}

          <div className="field-icon tela-busca">
            <Search size={18} aria-hidden="true" />
            <input
              type="text"
              className="input-field"
              placeholder="Filtrar clientes por nome ou código"
              aria-label="Filtrar clientes por nome ou código"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              autoComplete="off"
            />
          </div>

          <Ranking titulo="Clientes mais visitados" linhas={maisVisitados} vazio="Nenhuma visita encontrada." />

          {produtos.length > 0 && (
            <>
              <div className="card">
                <div className="form-group">
                  <label className="form-label" htmlFor="resumo-produto">Comparar preços do produto</label>
                  <select id="resumo-produto" className="input-field" value={produtoId} onChange={(event) => setProdutoEscolhido(event.target.value)}>
                    {produtos.map((item) => (
                      <option key={item.id} value={item.id}>{item.nome} ({item.clientes.size})</option>
                    ))}
                  </select>
                </div>
                <div className="segmented" role="group" aria-label="Tipo de preço">
                  {TIPOS.map((item) => (
                    <button key={item.id} type="button" aria-pressed={tipo === item.id} onClick={() => setTipo(item.id)}>{item.nome}</button>
                  ))}
                </div>
              </div>
              <Ranking titulo="Top 5 mais baratos" linhas={baratos} vazio="Nenhum cliente com esse preço no mês." />
              <Ranking titulo="Top 5 mais caros" linhas={caros} vazio="Nenhum cliente com esse preço no mês." />
            </>
          )}
        </>
      )}
    </div>
  );
};
