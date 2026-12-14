import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallVariant = 'icon' | 'block';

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
  const [helpOpen, setHelpOpen] = useState(false);
  const ios = isIosDevice();

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setHelpOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleClick = async () => {
    if (!deferredPrompt) {
      setHelpOpen(true);
      return;
    }

    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setInstalled(true);
    }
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
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setHelpOpen(false)}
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
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
              <h3 id="pwa-install-title" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                Instalar aplicativo
              </h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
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
                <p style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Share size={16} color="var(--primary)" />
                  Toque em <strong style={{ color: 'var(--text-primary)' }}>Compartilhar</strong> na barra do Safari.
                </p>
                <p>Escolha <strong style={{ color: 'var(--text-primary)' }}>Adicionar à Tela de Início</strong>.</p>
                <p>Confirme em <strong style={{ color: 'var(--text-primary)' }}>Adicionar</strong>.</p>
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.5 }}>
                Abra o menu do navegador e escolha <strong style={{ color: 'var(--text-primary)' }}>Instalar aplicativo</strong> ou o ícone de instalação na barra de endereço.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
};
