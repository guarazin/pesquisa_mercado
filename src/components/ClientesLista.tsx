import React, { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { CheckCircle2, ChevronRight, Search } from 'lucide-react';
import type { ClienteCarteira } from '../services/carteira';
import { semAcento } from '../services/texto';
import { normalizarDiaVisita } from '../services/agenda';
import { TelaTopo } from './TelaTopo';

interface ClientesListaProps {
  titulo: string;
  detalhe: string;
  clientes: ClienteCarteira[];
  pesquisados: Set<string>;
  vazio: string;
  onEscolher: (cliente: ClienteCarteira) => void;
  onVoltar: () => void;
}

export const ClientesLista: React.FC<ClientesListaProps> = ({ titulo, detalhe, clientes, pesquisados, vazio, onEscolher, onVoltar }) => {
  const [busca, setBusca] = useState('');
  const termo = semAcento(useDeferredValue(busca).trim());
  const listaRef = useRef<HTMLDivElement>(null);
  const [margem, setMargem] = useState(0);

  const visiveis = useMemo(
    () => termo
      ? clientes.filter((item) => semAcento(item.nome_cliente).includes(termo) || semAcento(item.codigo_cliente).includes(termo))
      : clientes,
    [clientes, termo]
  );

  useLayoutEffect(() => {
    if (listaRef.current) setMargem(listaRef.current.getBoundingClientRect().top + window.scrollY);
  }, []);

  const virtual = useWindowVirtualizer({
    count: visiveis.length,
    estimateSize: () => 72,
    gap: 8,
    overscan: 8,
    scrollMargin: margem,
    getItemKey: (index) => visiveis[index].id,
  });

  return (
    <div>
      <TelaTopo titulo={titulo} detalhe={detalhe} onVoltar={onVoltar} />

      <div className="field-icon tela-busca">
        <Search size={18} aria-hidden="true" />
        <input
          type="text"
          className="input-field"
          placeholder="Filtrar por nome ou código"
          aria-label="Filtrar por nome ou código"
          value={busca}
          onChange={(event) => {
            setBusca(event.target.value);
            window.scrollTo({ top: 0 });
          }}
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>

      {visiveis.length === 0 && (
        <p className="tela-vazia">{clientes.length === 0 ? vazio : 'Nenhum cliente com esse nome ou código.'}</p>
      )}

      <div ref={listaRef} style={{ position: 'relative', height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((row) => {
          const cliente = visiveis[row.index];
          const feito = pesquisados.has(cliente.id);
          const dia = normalizarDiaVisita(cliente.dia_visita);
          return (
            <button
              key={row.key}
              ref={virtual.measureElement}
              data-index={row.index}
              type="button"
              className="linha-cliente"
              style={{ transform: `translateY(${row.start - margem}px)` }}
              onClick={() => onEscolher(cliente)}
            >
              <span>
                <strong>{cliente.nome_cliente}</strong>
                <small>Cód: {cliente.codigo_cliente}{dia && ` · ${dia}`}</small>
              </span>
              {feito && <span className="linha-feito"><CheckCircle2 size={18} aria-hidden="true" /> Feito</span>}
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
