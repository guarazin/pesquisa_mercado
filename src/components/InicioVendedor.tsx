import React from 'react';
import { CalendarCheck2, ChartColumn, Mail, Users } from 'lucide-react';
import { porcento } from '../services/agenda';

export type TelaInicio = 'dia' | 'carteira' | 'mensagens' | 'resumo';

interface InicioVendedorProps {
  carregando: boolean;
  carteira: { total: number; feitos: number };
  dia: { total: number; feitos: number };
  nomeDia: string;
  semanaDefinida: boolean;
  nomeMes: string;
  naoLidas: number;
  onAbrir: (tela: TelaInicio) => void;
}

const Desempenho: React.FC<{ titulo: string; total: number; feitos: number; carregando: boolean; mostrarTotal?: boolean }> = ({
  titulo, total, feitos, carregando, mostrarTotal = false,
}) => {
  const pct = porcento(feitos, total);
  if (carregando) return <div className="skeleton home-card-skeleton" />;
  return (
    <>
      {mostrarTotal && <small>{total} {total === 1 ? 'cliente' : 'clientes'}</small>}
      {!mostrarTotal && <small>{total === 1 ? 'cliente' : 'clientes'}</small>}
      <span className="home-card-feito">{feitos} {feitos === 1 ? 'pesquisado' : 'pesquisados'} · {pct}%</span>
      <div className="home-bar" role="progressbar" aria-label={titulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </>
  );
};

export const InicioVendedor: React.FC<InicioVendedorProps> = ({
  carregando, carteira, dia, nomeDia, semanaDefinida, nomeMes, naoLidas, onAbrir,
}) => (
  <div className="home">
    <div className="home-cards">
      <button type="button" className="home-card is-main" onClick={() => onAbrir('dia')}>
        <span className="home-card-icon"><CalendarCheck2 size={24} aria-hidden="true" /></span>
        <span className="home-card-title">Clientes do Dia</span>
        <strong>{nomeDia}</strong>
        {semanaDefinida ? (
          <Desempenho titulo="Clientes do Dia" total={dia.total} feitos={dia.feitos} carregando={carregando} mostrarTotal />
        ) : (
          <small>Semana não definida</small>
        )}
      </button>

      <button type="button" className="home-card" onClick={() => onAbrir('carteira')}>
        <span className="home-card-icon"><Users size={24} aria-hidden="true" /></span>
        <span className="home-card-title">Carteira completa</span>
        <strong>{carregando ? '—' : carteira.total}</strong>
        <Desempenho titulo="Carteira completa" total={carteira.total} feitos={carteira.feitos} carregando={carregando} />
      </button>

      <button type="button" className={`home-card${naoLidas > 0 ? ' is-alert' : ''}`} onClick={() => onAbrir('mensagens')}>
        <span className="home-card-icon"><Mail size={24} aria-hidden="true" /></span>
        <span className="home-card-title">Mensagens</span>
        <strong>{naoLidas}</strong>
        <small>{naoLidas === 1 ? 'não lida' : 'não lidas'}</small>
      </button>

      <button type="button" className="home-card" onClick={() => onAbrir('resumo')}>
        <span className="home-card-icon"><ChartColumn size={24} aria-hidden="true" /></span>
        <span className="home-card-title">Resumo Mês</span>
        <strong>{nomeMes}</strong>
        <small>visitas e preços</small>
      </button>
    </div>
  </div>
);
