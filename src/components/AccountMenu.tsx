import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleUserRound, KeyRound, LogOut, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useOverlayBack } from '../services/nativeUi';
import { DownloadApkButton } from './DownloadApkButton';

interface AccountMenuProps {
  name?: string;
  detail?: string;
  onChangePassword: () => void;
  onSignOut: () => void;
}

export const AccountMenu: React.FC<AccountMenuProps> = ({ name, detail, onChangePassword, onSignOut }) => {
  const [open, setOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const close = () => setOpen(false);

  // Espera o menu sair do histórico antes de abrir a janela de senha.
  const openPassword = () => {
    window.addEventListener('popstate', () => onChangePassword(), { once: true });
    close();
  };

  useOverlayBack(open, close);

  return (
    <>
      <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label="Abrir menu da conta" aria-haspopup="dialog">
        <CircleUserRound size={22} />
      </button>

      {open && createPortal(
        <div className="sheet-scrim" onClick={close}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-head">
              <div style={{ minWidth: 0 }}>
                <h3 id="account-title">{name}</h3>
                {detail && <p>{detail}</p>}
              </div>
              <button type="button" className="icon-action" onClick={close} aria-label="Fechar">
                <X size={20} />
              </button>
            </div>

            <div className="segmented" role="group" aria-label="Tema">
              <button type="button" aria-pressed={theme === 'light'} onClick={() => theme !== 'light' && toggleTheme()}>
                <Sun size={18} aria-hidden="true" /> Claro
              </button>
              <button type="button" aria-pressed={theme === 'dark'} onClick={() => theme !== 'dark' && toggleTheme()}>
                <Moon size={18} aria-hidden="true" /> Escuro
              </button>
            </div>

            <DownloadApkButton />
            <button type="button" className="menu-item" onClick={openPassword}>
              <KeyRound size={20} aria-hidden="true" />
              <span>Alterar senha</span>
            </button>
            <button type="button" className="menu-item is-danger" onClick={() => { close(); onSignOut(); }}>
              <LogOut size={20} aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};
