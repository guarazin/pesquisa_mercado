import Dexie, { type Table } from 'dexie';

export type CatalogKey =
  | 'familias' | 'marcas' | 'produtos' | 'clientes'
  | 'semana' | 'visitasMes' | `resumo:${string}`;

export interface PendingSurveyItem {
  produto_id: string;
  produto_nome?: string;
  estoque: number;
  unidade_medida: string;
  preco_unidade: number | null;
  preco_caixa_varejo: number | null;
  preco_caixa_atacado: number | null;
  observacao: string | null;
}

export interface PendingSurvey {
  id: string;
  usuario_id: string;
  cliente_id: string;
  latitude: number | null;
  longitude: number | null;
  gps_precisao: number | null;
  data_hora: string;
  itens: PendingSurveyItem[];
  cliente_nome?: string;
  cliente_codigo?: string;
  cliente_canal?: string;
  cliente_subcanal?: string;
}

interface CatalogRecord {
  key: CatalogKey;
  data: unknown[];
  updatedAt: string;
}

class OfflineDatabase extends Dexie {
  pendingSurveys!: Table<PendingSurvey, string>;
  catalogs!: Table<CatalogRecord, CatalogKey>;

  constructor() {
    super('guaracamp-pesquisa');
    this.version(1).stores({
      pendingSurveys: 'id',
      catalogs: 'key',
    });
  }
}

export const offlineDb = new OfflineDatabase();

const LEGACY_CATALOGS: { storageKey: string; key: CatalogKey }[] = [
  { storageKey: 'cached_familias', key: 'familias' },
  { storageKey: 'cached_marcas', key: 'marcas' },
  { storageKey: 'cached_produtos', key: 'produtos' },
  { storageKey: 'cached_clientes', key: 'clientes' },
];

let migration: Promise<void> | null = null;

async function migrateFromLocalStorage() {
  const rawPending = localStorage.getItem('pending_pesquisas');
  if (rawPending) {
    const parsed = JSON.parse(rawPending);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const surveys = parsed.map((item: PendingSurvey, index: number) => ({
        ...item,
        id: item.id || `legacy_${index}_${String(item.data_hora || Date.now())}`,
      }));
      await offlineDb.pendingSurveys.bulkPut(surveys);
    }
    localStorage.removeItem('pending_pesquisas');
  }

  for (const catalog of LEGACY_CATALOGS) {
    const raw = localStorage.getItem(catalog.storageKey);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        await offlineDb.catalogs.put({
          key: catalog.key,
          data: parsed,
          updatedAt: new Date().toISOString(),
        });
      }
      localStorage.removeItem(catalog.storageKey);
    } catch (error) {
      console.error(`Falha ao migrar ${catalog.storageKey}:`, error);
    }
  }
}

function ensureMigrated() {
  if (!migration) {
    migration = migrateFromLocalStorage().catch((error) => {
      migration = null;
      throw error;
    });
  }
  return migration;
}

export function queryPendingSurveys(): Promise<PendingSurvey[]> {
  return ensureMigrated().then(() => offlineDb.pendingSurveys.toArray());
}

export async function listPendingSurveys(): Promise<PendingSurvey[]> {
  return queryPendingSurveys();
}

export async function enqueuePendingSurvey(survey: PendingSurvey): Promise<PendingSurvey[]> {
  await ensureMigrated();
  await offlineDb.pendingSurveys.put(survey);
  return offlineDb.pendingSurveys.toArray();
}

export async function replacePendingSurveys(surveys: PendingSurvey[]): Promise<void> {
  await ensureMigrated();
  await offlineDb.transaction('rw', offlineDb.pendingSurveys, async () => {
    await offlineDb.pendingSurveys.clear();
    if (surveys.length > 0) {
      await offlineDb.pendingSurveys.bulkPut(surveys);
    }
  });
}

export async function getCatalog<T>(key: CatalogKey): Promise<T[] | null> {
  await ensureMigrated();
  const record = await offlineDb.catalogs.get(key);
  if (!record) return null;
  return record.data as T[];
}

/** Para useLiveQuery: lê direto do Dexie, sem esperar nada antes, senão a tela não é avisada das mudanças. */
export function queryCatalog<T>(key: CatalogKey): Promise<T[] | null> {
  return offlineDb.catalogs.get(key).then((record) => (record ? record.data as T[] : null));
}

export async function saveCatalog<T>(key: CatalogKey, data: T[]): Promise<void> {
  await ensureMigrated();
  await offlineDb.catalogs.put({
    key,
    data,
    updatedAt: new Date().toISOString(),
  });
}
