const SYNC_TAG = 'guaracamp-pesquisas';

export async function requestPendingSync() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }).sync;
    if (!syncManager) return;
    await syncManager.register(SYNC_TAG);
  } catch (error) {
    console.warn('Reenvio em segundo plano indisponível:', error);
  }
}
