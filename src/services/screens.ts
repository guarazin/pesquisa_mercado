import { readCachedProfile } from './profileCache';

const RELOAD_KEY = 'guaracamp-recarga';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Depois de uma publicação, a versão guardada no aparelho pode pedir uma tela que não existe mais.
// Espera a versão nova terminar de baixar e recarrega, no máximo uma vez a cada 30 segundos.
async function reloadWithNewVersion(): Promise<boolean> {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
  if (!navigator.onLine || Date.now() - last < 30_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));

  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) {
    const newVersionActive = new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    });
    await registration.update().catch(() => undefined);
    if (registration.installing || registration.waiting) {
      await Promise.race([newVersionActive, wait(15_000)]);
    }
  }
  window.location.reload();
  return true;
}

const withRecovery = <T,>(load: () => Promise<T>) => () =>
  load().catch(async (error: unknown) => {
    if (!(await reloadWithNewVersion())) throw error;
    return new Promise<T>(() => {}); // a página está recarregando
  });

export const loadPanel = withRecovery(() => import('../views/AdminDashboard'));
export const loadSeller = withRecovery(() => import('../views/PesquisaFluxo'));

// Quem já entrou neste aparelho: baixa a tela dele junto com o resto, sem esperar a sessão.
const knownRole = readCachedProfile()?.regra;
const knownScreen: Promise<unknown> = knownRole
  ? (knownRole === 'Vendedor' ? loadSeller() : loadPanel()).catch(() => undefined)
  : Promise.resolve();

// Com a tela já em mãos, o app abre direto nela. Se a rede demorar, mostra o carregamento.
export const firstScreenReady = () => Promise.race([knownScreen, wait(400)]);
