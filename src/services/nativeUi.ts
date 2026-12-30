import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const OVERLAY_KEY = 'guaracampOverlay';
const openOverlays: symbol[] = [];
let suppressOverlayPop = false;
let entriesToRelease = 0;

// Fechar duas telas de uma vez, ou trocar uma pela outra, mexe no histórico uma vez só.
function releaseHistoryEntry() {
  entriesToRelease += 1;
  if (entriesToRelease > 1) return;
  queueMicrotask(() => {
    const count = entriesToRelease;
    entriesToRelease = 0;
    if (count === 0) return;
    // O voltar é assíncrono: só libera depois que ele acontecer de fato.
    suppressOverlayPop = true;
    window.addEventListener('popstate', () => { suppressOverlayPop = false; }, { once: true });
    history.go(-count);
  });
}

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

    const id = Symbol('overlay');
    let closedByHistory = false;
    let hasEntry = false;
    const pushEntry = () => {
      hasEntry = true;
      history.pushState({ [OVERLAY_KEY]: true }, '');
    };

    const onPop = (event: PopStateEvent) => {
      // Com telas empilhadas, o Voltar fecha só a de cima.
      if (suppressOverlayPop || !hasEntry || openOverlays[openOverlays.length - 1] !== id) return;
      event.stopImmediatePropagation();
      closedByHistory = true;
      onCloseRef.current();
    };

    openOverlays.push(id);
    window.addEventListener('popstate', onPop);
    if (entriesToRelease > 0) {
      entriesToRelease -= 1;
      hasEntry = true;
    } else if (suppressOverlayPop) {
      // Outra tela ainda está saindo do histórico: entra logo depois dela.
      window.addEventListener('popstate', pushEntry, { once: true });
    } else {
      pushEntry();
    }

    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('popstate', pushEntry);
      openOverlays.splice(openOverlays.indexOf(id), 1);
      if (hasEntry && !closedByHistory && history.state?.[OVERLAY_KEY]) releaseHistoryEntry();
    };
  }, [open]);
}
