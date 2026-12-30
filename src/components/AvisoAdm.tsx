import React from 'react';
import { createPortal } from 'react-dom';
import { Mail } from 'lucide-react';
import { useOverlayBack } from '../services/nativeUi';
import type { Mensagem } from '../services/mensagens';

interface AvisoAdmProps {
  mensagem: Mensagem;
  restantes: number;
  onLida: () => void;
  onResponder: () => void;
  onAdiar: () => void;
}

export const AvisoAdm: React.FC<AvisoAdmProps> = ({ mensagem, restantes, onLida, onResponder, onAdiar }) => {
  useOverlayBack(true, onAdiar);

  return createPortal(
    <div className="sheet-scrim">
      <div className="sheet aviso-adm" role="dialog" aria-modal="true" aria-labelledby="aviso-adm-titulo">
        <div className="aviso-adm-topo">
          <span className="home-card-icon"><Mail size={24} aria-hidden="true" /></span>
          <div>
            <h3 id="aviso-adm-titulo">Mensagem de {mensagem.remetente_nome}</h3>
            <p>Administrador · {new Date(mensagem.criada_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
          </div>
        </div>
        <p className="mensagem-texto">{mensagem.texto}</p>
        {restantes > 0 && <p className="text-sm text-secondary">Mais {restantes} {restantes === 1 ? 'mensagem' : 'mensagens'} depois desta.</p>}
        <div className="grid-2">
          <button type="button" className="btn btn-secondary" onClick={onResponder}>Responder</button>
          <button type="button" className="btn btn-primary" onClick={onLida}>Já li</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
