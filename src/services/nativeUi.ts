import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const OVERLAY_KEY = 'guaracampOverlay';
let suppressOverlayPop = false;

export function withViewTransition(update: () => void) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || typeof document.startViewTransition !== 'function') {
    update();
    return;
  }

  document.startViewTransition(() => {
    flushSync(update);
  });
}

export function persistAppStorage() {
  const storage = navigator.storage;
  if (!storage?.persist) return;

  const request = () => {
    storage.persist().catch(() => undefined);
  };

  if (!storage.persisted) {
    request();
    return;
  }

  storage.persisted().then((already) => {
    if (!already) request();
  }).catch(() => undefined);
}

export function useOverlayBack(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    let closedByHistory = false;
    history.pushState({ [OVERLAY_KEY]: true }, '');

    const onPop = () => {
      if (suppressOverlayPop) return;
      closedByHistory = true;
      onCloseRef.current();
    };

    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!closedByHistory && history.state?.[OVERLAY_KEY]) {
        // O voltar é assíncrono: só libera depois que ele acontecer de fato.
        suppressOverlayPop = true;
        window.addEventListener('popstate', () => { suppressOverlayPop = false; }, { once: true });
        history.back();
      }
    };
  }, [open]);
}
