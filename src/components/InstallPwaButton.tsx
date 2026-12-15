import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useOverlayBack } from '../services/nativeUi';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallWindow = Window & {
  __pwaPrompt?: BeforeInstallPromptEvent | null;
};

type InstallVariant = 'icon' | 'block';

const installWindow = () => window as InstallWindow;

const readPrompt = () => installWindow().__pwaPrompt ?? null;

const isStandalone = () => {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
};

const isIosDevice = () => {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const iPadOs = window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/i.test(ua) || iPadOs;
};

export const InstallPwaButton: React.FC<{ variant?: InstallVariant }> = ({ variant = 'icon' }) => {
  const [installed, setInstalled] = useState(isStandalone);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [waitingBrowser, setWaitingBrowser] = useState(false);
  const ios = isIosDevice();

  useOverlayBack(confirmOpen, () => setConfirmOpen(false));

  useEffect(() => {
    const syncPrompt = () => {
      const prompt = readPrompt();
      if (prompt) setDeferredPrompt(prompt);
    };
    const onInstalled = () => {
      installWindow().__pwaPrompt = null;
      setInstalled(true);
      setDeferredPrompt(null);
      setConfirmOpen(false);
    };

    syncPrompt();
    window.addEventListener('pwa-install-available', syncPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('pwa-install-available', syncPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const launchInstall = async (promptEvent: BeforeInstallPromptEvent) => {
    setConfirmOpen(false);
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    installWindow().__pwaPrompt = null;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setInstalled(true);
    }
  };

  const handleClick = async () => {
    const promptEvent = deferredPrompt || readPrompt();
    if (promptEvent) {
      await launchInstall(promptEvent);
      return;
    }
    setWaitingBrowser(false);
    setConfirmOpen(true);
  };

  const confirmInstall = async () => {
    const promptEvent = deferredPrompt || readPrompt();
    if (!promptEvent) {
      setWaitingBrowser(true);
      return;
    }
    await launchInstall(promptEvent);
  };

  const button = variant === 'block' ? (
    <button
      type="button"
      onClick={handleClick}
      className="btn btn-secondary"
      style={{
        width: '100%',
        minHeight: '40px',
        height: '40px',
        padding: '0 14px',
        fontSize: '0.85rem',
        fontWeight: '600',
        borderRadius: 'var(--border-radius-md)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: '10px',
        backgroundColor: 'var(--bg-tertiary)',
        border: '1px solid var(--border-color)',
        color: 'var(--text-primary)',
      }}
    >
      <Download size={16} color="var(--primary)" />
      <span>Instalar aplicativo</span>
    </button>
  ) : (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Instalar aplicativo"
      title="Instalar aplicativo"
      style={{
        background: 'var(--bg-tertiary)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--border-radius-full)',
        width: '40px',
        height: '40px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        color: 'var(--primary)',
      }}
    >
      <Download size={18} />
    </button>
  );

  return (
    <>
      {button}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setConfirmOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            className="glass-panel"
            onClick={(event) => event.stopPropagation()}
            style={{
              width: 'min(420px, 100%)',
              borderRadius: 'var(--border-radius-lg)',
              padding: '20px',
              marginBottom: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <h3 id="pwa-install-title" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                Instalar aplicativo
              </h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                aria-label="Fechar"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                }}
              >
                <X size={18} />
              </button>
            </div>
            {ios ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                <p>No iPhone a instalação é confirmada pelo Safari.</p>
                <p style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Share size={16} color="var(--primary)" />
                  Toque em <strong style={{ color: 'var(--text-primary)' }}>Compartilhar</strong>, depois em <strong style={{ color: 'var(--text-primary)' }}>Adicionar à Tela de Início</strong>.
                </p>
              </div>
            ) : (
              <>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.5 }}>
                  O Guaracamp será adicionado à tela inicial. Na próxima tela, confirme em Instalar.
                </p>
                <button type="button" className="btn btn-primary" onClick={confirmInstall}>
                  Instalar
                </button>
                {waitingBrowser && (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.45 }}>
                    O Chrome ainda não liberou a confirmação. Atualize a página, toque em Instalar de novo e aceite o aviso do navegador.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
