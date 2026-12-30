import React from 'react';
import { ArrowLeft } from 'lucide-react';

export const TelaTopo: React.FC<{ titulo: string; detalhe?: string; onVoltar: () => void; children?: React.ReactNode }> = ({
  titulo, detalhe, onVoltar, children,
}) => (
  <div className="tela-topo">
    <button type="button" className="icon-action" onClick={onVoltar} aria-label="Voltar">
      <ArrowLeft size={22} />
    </button>
    <div>
      <h3>{titulo}</h3>
      {detalhe && <p>{detalhe}</p>}
    </div>
    {children}
  </div>
);
