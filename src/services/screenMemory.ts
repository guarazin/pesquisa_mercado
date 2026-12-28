const STORAGE_KEY = 'guaracamp-tela';

type Memory = Record<string, unknown>;

function readAll(): Memory {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw) as unknown;
    return data && typeof data === 'object' ? data as Memory : {};
  } catch {
    return {};
  }
}

export function readScreen<T>(slot: string): T | null {
  const value = readAll()[slot];
  return value == null ? null : value as T;
}

export function writeScreen(slot: string, value: unknown) {
  try {
    const data = readAll();
    data[slot] = value;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // A sessão pode estar cheia ou indisponível. A tela em memória continua valendo.
  }
}

export function clearScreen() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignora falha ao limpar a sessão.
  }
}
