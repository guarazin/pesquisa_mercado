import React, { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { supabase, uniqueCarteiras, zonaPermitida } from '../services/supabase';
import { enqueuePendingSurvey, getCatalog, listPendingSurveys, queryCatalog, queryPendingSurveys, replacePendingSurveys, saveCatalog } from '../services/offlineDb';
import { requestPendingSync } from '../services/pendingSync';
import { useOverlayBack, withViewTransition } from '../services/nativeUi';
import { readScreen, writeScreen } from '../services/screenMemory';
import { SkeletonList } from '../components/SkeletonList';
import { AccountMenu } from '../components/AccountMenu';
import { InicioVendedor, type TelaInicio } from '../components/InicioVendedor';
import { ClientesLista } from '../components/ClientesLista';
import { TelaTopo } from '../components/TelaTopo';
import { AvisoAdm } from '../components/AvisoAdm';
import { buscarSemana, diaDaAgenda, limitesDoMes, mesDe, nomeDoDia, nomeDoMes, useHoje, visitaNoDia, type ConfigSemana } from '../services/agenda';
import { atualizarVisitasDoMes, buscarCarteira, registrarCarteiraDoMes, type ClienteCarteira, type VisitaMes } from '../services/carteira';
import { useMensagens } from '../services/mensagens';
import {
  Trash2,
  MapPin, CheckCircle2, RefreshCw, ShoppingCart, ClipboardPlus, CloudUpload, History
} from 'lucide-react';

const Mensagens = lazy(() => import('../components/Mensagens').then((mod) => ({ default: mod.Mensagens })));
const ResumoMes = lazy(() => import('../components/ResumoMes').then((mod) => ({ default: mod.ResumoMes })));

const TELAS_INICIO: TelaInicio[] = ['dia', 'carteira', 'mensagens', 'resumo'];

type Cliente = ClienteCarteira;

interface ColetaItem {
  produtoId: string;
  produtoNome: string;
  familiaNome: string;
  marcaNome: string;
  estoque: number;
  unidadeMedida: string;
  precoUnidade: number | null;
  precoCaixaVarejo: number | null;
  precoCaixaAtacado: number | null;
  observacao: string;
}

type SellerDraft = {
  phase?: 'buscar_cliente' | 'pesquisando' | 'sucesso';
  surveyStep?: 1 | 2 | 3;
  activeSubTab?: 'nova' | 'historico' | 'pendentes';
  telaInicio?: TelaInicio | null;
  clientFound?: Cliente | null;
  selectedFamilia?: any;
  selectedMarca?: any;
  selectedProdutoId?: string;
  estoque?: string;
  unidadeMedida?: string;
  precoUnidade?: string;
  precoCaixaVarejo?: string;
  precoCaixaAtacado?: string;
  observacao?: string;
  basket?: ColetaItem[];
  offlineSuccess?: boolean;
  gpsData?: { latitude: number | null; longitude: number | null; precisao: number | null };
};

function draftText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export const PesquisaFluxo: React.FC = () => {
  const { profile, signOut } = useAuth();
  const [draft] = useState(() => readScreen<SellerDraft>('vendedor') ?? {});
  const restoredClient = draft.clientFound && draft.clientFound.id ? draft.clientFound : null;
  const restoredPhase = restoredClient && (draft.phase === 'pesquisando' || draft.phase === 'sucesso')
    ? draft.phase
    : 'buscar_cliente';
  
  // Operational phase: 'buscar_cliente' | 'pesquisando' | 'sucesso'
  const [phase, setPhase] = useState<'buscar_cliente' | 'pesquisando' | 'sucesso'>(restoredPhase);
  
  // Step in the product collection: 1 (Family) | 2 (Brand) | 3 (Product & Values)
  const [surveyStep, setSurveyStep] = useState<1 | 2 | 3>(
    draft.surveyStep === 2 || draft.surveyStep === 3 ? draft.surveyStep : 1
  );

  const [clientFound, setClientFound] = useState<Cliente | null>(restoredClient);

  // Tab control
  const [activeSubTab, setActiveSubTab] = useState<'nova' | 'historico' | 'pendentes'>(
    draft.activeSubTab === 'historico' || draft.activeSubTab === 'pendentes' ? draft.activeSubTab : 'nova'
  );
  const [motionDir, setMotionDir] = useState<'forward' | 'back'>('forward');
  const screenClass = motionDir === 'back' ? 'screen-back' : 'screen-forward';

  // Offline & Pending State
  const pendingSalvas = useLiveQuery(() => queryPendingSurveys(), []);
  const pendingList = useMemo(() => pendingSalvas ?? [], [pendingSalvas]);
  const pendingCount = pendingList.length;
  const [offlineSuccess, setOfflineSuccess] = useState(Boolean(draft.offlineSuccess));
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const isSyncingRef = useRef(false);

  // Password Modal State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // History state
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedSurveyDetails, setSelectedSurveyDetails] = useState<any | null>(null);

  // Tela inicial: resumo, cards e o que abre a partir deles
  const [telaInicio, setTelaInicio] = useState<TelaInicio | null>(
    draft.telaInicio && TELAS_INICIO.includes(draft.telaInicio) ? draft.telaInicio : null
  );
  const [responderId, setResponderId] = useState<string | null>(null);
  const [avisosAdiados, setAvisosAdiados] = useState<string[]>([]);
  const [avisosDaAbertura, setAvisosDaAbertura] = useState<string[] | null>(null);
  const caixa = useMensagens(profile?.id);
  const hoje = useHoje();
  const mesAtual = mesDe(hoje);
  const clientesSalvos = useLiveQuery(() => queryCatalog<Cliente>('clientes'), []);
  const visitasSalvas = useLiveQuery(() => queryCatalog<VisitaMes>('visitasMes'), []);
  const semanaSalva = useLiveQuery(() => queryCatalog<ConfigSemana>('semana'), []);
  const diaAgenda = diaDaAgenda(semanaSalva?.[0] ?? null, hoje);

  const carteira = useMemo(
    () => (clientesSalvos ?? []).filter((c) => c.ativo && zonaPermitida(c.zona, profile?.carteiras)),
    [clientesSalvos, profile?.carteiras]
  );
  const codigoDia = diaAgenda?.codigo ?? '';
  const clientesDoDia = useMemo(
    () => codigoDia ? carteira.filter((c) => visitaNoDia(c.dia_visita, codigoDia)) : [],
    [carteira, codigoDia]
  );
  const pesquisadosNoMes = useMemo(() => {
    const { inicio, fim } = limitesDoMes(mesAtual);
    const visitas = [...(visitasSalvas ?? []), ...pendingList];
    return new Set(
      visitas
        .filter((v) => v.usuario_id === profile?.id && Date.parse(v.data_hora) >= Date.parse(inicio) && Date.parse(v.data_hora) < Date.parse(fim))
        .map((v) => v.cliente_id)
    );
  }, [visitasSalvas, pendingList, mesAtual, profile?.id]);
  const contarFeitos = (lista: Cliente[]) => lista.filter((c) => pesquisadosNoMes.has(c.id)).length;

  const naTelaInicial = phase === 'buscar_cliente' && activeSubTab === 'nova';
  const abrirTelaInicio = (tela: TelaInicio) => {
    withViewTransition(() => {
      setMotionDir('forward');
      setTelaInicio(tela);
      setClientFound(null);
    });
    window.scrollTo({ top: 0 });
  };
  const fecharTelaInicio = () => {
    withViewTransition(() => {
      setMotionDir('back');
      setTelaInicio(null);
      setResponderId(null);
    });
    window.scrollTo({ top: 0 });
  };
  const escolherCliente = (cliente: Cliente) => {
    withViewTransition(() => {
      setMotionDir('forward');
      setClientFound(cliente);
    });
    window.scrollTo({ top: 0 });
  };
  const soltarCliente = () => {
    withViewTransition(() => {
      setMotionDir('back');
      setClientFound(null);
    });
  };

  useOverlayBack(naTelaInicial && telaInicio !== null, fecharTelaInicio);
  useOverlayBack(naTelaInicial && clientFound !== null, soltarCliente);
  useOverlayBack(showPasswordModal, () => setShowPasswordModal(false));
  useOverlayBack(Boolean(selectedSurveyDetails), () => setSelectedSurveyDetails(null));

  // Conta as visitas do mês ao abrir, ao voltar para o início e quando a fila offline é enviada.
  useEffect(() => {
    if (!profile?.id || phase === 'pesquisando' || !navigator.onLine) return;
    atualizarVisitasDoMes(profile.id, mesAtual).catch((err) => console.warn('Visitas do mês não atualizadas agora:', err));
  }, [profile?.id, mesAtual, phase, pendingCount]);

  useEffect(() => {
    const conferir = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      buscarSemana()
        .then(({ config }) => saveCatalog('semana', config ? [config] : []))
        .catch((err) => console.warn('Semana da agenda não atualizada agora:', err));
    };
    conferir();
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('online', conferir);
    return () => {
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('online', conferir);
    };
  }, []);

  // Mensagem do ADM abre sozinha. No meio de uma pesquisa, só as que já esperavam na abertura do app.
  const avisosAdm = caixa.naoLidas.filter((item) => item.remetente_regra === 'Administrador').reverse();
  useEffect(() => {
    if (caixa.carregou && avisosDaAbertura === null) setAvisosDaAbertura(avisosAdm.map((item) => item.id));
  }, [caixa.carregou, avisosDaAbertura, avisosAdm]);
  const avisosParaAbrir = avisosAdm.filter((item) =>
    !avisosAdiados.includes(item.id) && (phase !== 'pesquisando' || !avisosDaAbertura || avisosDaAbertura.includes(item.id))
  );
  const lendoMensagens = naTelaInicial && telaInicio === 'mensagens';
  const avisoAberto = lendoMensagens || showPasswordModal ? undefined : avisosParaAbrir[0];
  const responderAviso = (id: string) => {
    caixa.marcarLida(id);
    if (phase === 'pesquisando') {
      toast.info('Termine esta pesquisa e responda em Mensagens, na tela inicial.');
      return;
    }
    setResponderId(id);
    setPhase('buscar_cliente');
    setActiveSubTab('nova');
    abrirTelaInicio('mensagens');
  };

  const savePendingSurveyLocally = async (surveyData: any) => {
    try {
      await enqueuePendingSurvey(surveyData);
      void requestPendingSync();
      return true;
    } catch (err) {
      console.error('Error saving pending survey locally:', err);
      return false;
    }
  };

  const syncPendingSurveysSilently = async (list: any[]) => {
    if (isSyncingRef.current) return;
    if (list.length === 0) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    let successCount = 0;
    const remainingList: any[] = [];

    try {
      for (const survey of list) {
        try {
          const { data: pesquisaObj, error: pError } = await supabase
            .from('pesquisas')
            .insert({
              usuario_id: survey.usuario_id,
              cliente_id: survey.cliente_id,
              latitude: survey.latitude,
              longitude: survey.longitude,
              gps_precisao: survey.gps_precisao,
              data_hora: survey.data_hora
            })
            .select()
            .single();

          if (pError) throw pError;

          const itemsToInsert = survey.itens.map((item: any) => ({
            pesquisa_id: pesquisaObj.id,
            produto_id: item.produto_id,
            estoque: item.estoque,
            unidade_medida: item.unidade_medida,
            preco_unidade: item.preco_unidade,
            preco_caixa_varejo: item.preco_caixa_varejo,
            preco_caixa_atacado: item.preco_caixa_atacado,
            observacao: item.observacao
          }));

          const { error: iError } = await supabase
            .from('pesquisa_itens')
            .insert(itemsToInsert);

          if (iError) throw iError;
          successCount++;
        } catch (err) {
          console.error('Silent sync error:', err);
          remainingList.push(survey);
        }
      }

      await replacePendingSurveys(remainingList);

      if (successCount > 0) {
        toast.success(`Sinal restabelecido. ${successCount} pesquisa(s) enviada(s).`);
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  };

  const syncPendingSurveys = async () => {
    if (isSyncingRef.current) return;
    const list = await listPendingSurveys();
    if (list.length === 0) return;

    if (!navigator.onLine) {
      toast.error('Você está offline. Conecte-se à internet para sincronizar.');
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    setSyncStatus('Sincronizando pesquisas pendentes...');

    let successCount = 0;
    const remainingList: any[] = [];

    try {
      for (const survey of list) {
        try {
          const { data: pesquisaObj, error: pError } = await supabase
            .from('pesquisas')
            .insert({
              usuario_id: survey.usuario_id,
              cliente_id: survey.cliente_id,
              latitude: survey.latitude,
              longitude: survey.longitude,
              gps_precisao: survey.gps_precisao,
              data_hora: survey.data_hora
            })
            .select()
            .single();

          if (pError) throw pError;

          const itemsToInsert = survey.itens.map((item: any) => ({
            pesquisa_id: pesquisaObj.id,
            produto_id: item.produto_id,
            estoque: item.estoque,
            unidade_medida: item.unidade_medida,
            preco_unidade: item.preco_unidade,
            preco_caixa_varejo: item.preco_caixa_varejo,
            preco_caixa_atacado: item.preco_caixa_atacado,
            observacao: item.observacao
          }));

          const { error: iError } = await supabase
            .from('pesquisa_itens')
            .insert(itemsToInsert);

          if (iError) throw iError;
          successCount++;
        } catch (err) {
          console.error('Error syncing survey:', survey, err);
          remainingList.push(survey);
        }
      }

      await replacePendingSurveys(remainingList);

      if (successCount > 0) {
        toast.success(`Sincronização concluída: ${successCount} pesquisa(s) enviada(s).`);
      }
      if (remainingList.length > 0) {
        toast.warning(`${remainingList.length} pesquisa(s) continuam na fila local.`);
      }
    } finally {
      setIsSyncing(false);
      setSyncStatus(null);
      isSyncingRef.current = false;
    }
  };

  // O perfil guardado abre a tela antes da rede: se a carteira mudou, recarrega os clientes.
  const carteirasKey = (profile?.carteiras || []).join('|');

  // Load static lists on component mount with caching
  useEffect(() => {
    const loadStaticData = async () => {
      // 1. Try to load from IndexedDB first
      try {
        const [cachedFamilias, cachedMarcas, cachedProdutos] = await Promise.all([
          getCatalog('familias'),
          getCatalog('marcas'),
          getCatalog('produtos'),
        ]);
        if (cachedFamilias) setFamilias(cachedFamilias);
        if (cachedMarcas) setMarcas(cachedMarcas);
        if (cachedProdutos) setProdutos(cachedProdutos);
      } catch (e) {
        console.error('Error parsing cached static data:', e);
      }

      // 2. Fetch fresh online data and save to cache
      try {
        const clientesPromise = buscarCarteira(uniqueCarteiras(profile?.carteiras || [])).catch((err) => {
          console.error('Error loading clients:', err);
          return null;
        });
        const [fRes, mRes, pRes, clientes] = await Promise.all([
          supabase.from('familias').select('*').order('nome'),
          supabase.from('marcas').select('*').order('nome'),
          supabase.from('produtos').select('*').eq('ativo', true).order('nome'),
          clientesPromise
        ]);
        
        if (!fRes.error && fRes.data) {
          setFamilias(fRes.data);
          await saveCatalog('familias', fRes.data);
        }
        if (!mRes.error && mRes.data) {
          setMarcas(mRes.data);
          await saveCatalog('marcas', mRes.data);
        }
        if (!pRes.error && pRes.data) {
          setProdutos(pRes.data);
          await saveCatalog('produtos', pRes.data);
        }
        if (clientes) {
          await saveCatalog('clientes', clientes);
          if (profile) await registrarCarteiraDoMes(profile.id, mesDe(new Date()), clientes.length);
        }
      } catch (err) {
        console.error('Error loading fresh static data:', err);
      }
    };
    loadStaticData();

    // Event listener for online status to auto-sync
    const handleOnline = async () => {
      const list = await listPendingSurveys();
      if (list.length > 0) {
        syncPendingSurveysSilently(list);
      }
    };

    window.addEventListener('online', handleOnline);

    const handleSyncMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'SYNC_PENDING_SURVEYS') return;
      void listPendingSurveys().then((list) => {
        if (list.length > 0) syncPendingSurveysSilently(list);
      });
    };
    navigator.serviceWorker?.addEventListener('message', handleSyncMessage);
    void requestPendingSync();

    // Polling fallback: check connection and sync every 15 seconds
    const interval = setInterval(() => {
      if (!navigator.onLine) return;
      void listPendingSurveys().then((list) => {
        if (list.length > 0) {
          syncPendingSurveysSilently(list);
        }
      });
    }, 15000);

    return () => {
      window.removeEventListener('online', handleOnline);
      navigator.serviceWorker?.removeEventListener('message', handleSyncMessage);
      clearInterval(interval);
    };
  }, [carteirasKey]);

  // Update password in Supabase Auth
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 6) {
      setPasswordError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('As senhas não coincidem.');
      return;
    }

    try {
      setPasswordLoading(true);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordSuccess('Senha alterada com sucesso!');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess(null);
      }, 2000);
    } catch (err: any) {
      console.error('Error updating password:', err);
      setPasswordError(err.message || 'Erro ao atualizar a senha.');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Support lists from DB
  const [familias, setFamilias] = useState<any[]>([]);
  const [marcas, setMarcas] = useState<any[]>([]);
  const [produtos, setProdutos] = useState<any[]>([]);

  // Selected values for current item
  const [selectedFamilia, setSelectedFamilia] = useState<any>(draft.selectedFamilia ?? null);
  const [selectedMarca, setSelectedMarca] = useState<any>(draft.selectedMarca ?? null);
  const [selectedProdutoId, setSelectedProdutoId] = useState(draftText(draft.selectedProdutoId));
  
  // Form fields for current product item
  const [estoque, setEstoque] = useState(draftText(draft.estoque));
  const [unidadeMedida, setUnidadeMedida] = useState<string>(draftText(draft.unidadeMedida, 'Caixa'));
  const [precoUnidade, setPrecoUnidade] = useState(draftText(draft.precoUnidade));
  const [precoCaixaVarejo, setPrecoCaixaVarejo] = useState(draftText(draft.precoCaixaVarejo));
  const [precoCaixaAtacado, setPrecoCaixaAtacado] = useState(draftText(draft.precoCaixaAtacado));
  const [observacao, setObservacao] = useState(draftText(draft.observacao));

  // Cart of products collected in this visit
  const [basket, setBasket] = useState<ColetaItem[]>(Array.isArray(draft.basket) ? draft.basket : []);
  
  // GPS state
  const [gpsData, setGpsData] = useState<{ latitude: number | null, longitude: number | null, precisao: number | null }>(
    draft.gpsData && typeof draft.gpsData === 'object'
      ? {
          latitude: typeof draft.gpsData.latitude === 'number' ? draft.gpsData.latitude : null,
          longitude: typeof draft.gpsData.longitude === 'number' ? draft.gpsData.longitude : null,
          precisao: typeof draft.gpsData.precisao === 'number' ? draft.gpsData.precisao : null,
        }
      : { latitude: null, longitude: null, precisao: null }
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);

  const [loadingSubmit, setLoadingSubmit] = useState(false);

  useEffect(() => {
    writeScreen('vendedor', {
      phase,
      surveyStep,
      activeSubTab,
      telaInicio,
      clientFound,
      selectedFamilia,
      selectedMarca,
      selectedProdutoId,
      estoque,
      unidadeMedida,
      precoUnidade,
      precoCaixaVarejo,
      precoCaixaAtacado,
      observacao,
      basket,
      offlineSuccess,
      gpsData,
    });
  }, [
    phase, surveyStep, activeSubTab, telaInicio, clientFound, selectedFamilia, selectedMarca, selectedProdutoId,
    estoque, unidadeMedida, precoUnidade, precoCaixaVarejo, precoCaixaAtacado, observacao, basket, offlineSuccess, gpsData,
  ]);

  // Start survey
  const startSurvey = () => {
    if (!clientFound) return;
    
    // Fetch GPS coordinates eagerly when starting survey
    captureGps();
    withViewTransition(() => {
      setMotionDir('forward');
      setPhase('pesquisando');
      setSurveyStep(1);
      setBasket([]);
    });
  };

  // GPS Capture
  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatusMsg('GPS não suportado neste navegador.');
      return;
    }

    setGpsLoading(true);
    setGpsStatusMsg('Obtendo localização GPS...');

    const options = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsData({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          precisao: position.coords.accuracy
        });
        setGpsLoading(false);
        setGpsStatusMsg(`GPS OK (Precisão: ${Math.round(position.coords.accuracy)}m)`);
      },
      (error) => {
        console.warn('GPS Error:', error);
        setGpsLoading(false);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setGpsStatusMsg('GPS bloqueado pelo usuário.');
            break;
          case error.POSITION_UNAVAILABLE:
            setGpsStatusMsg('Sinal de GPS indisponível.');
            break;
          case error.TIMEOUT:
            setGpsStatusMsg('Tempo esgotado ao buscar GPS.');
            break;
          default:
            setGpsStatusMsg('Erro ao obter GPS.');
            break;
        }
      },
      options
    );
  };

  // Step 1: Select Family
  const handleSelectFamilia = (fam: any) => {
    withViewTransition(() => {
      setSelectedFamilia(fam);
      setMotionDir('forward');
      setSurveyStep(2);
    });
  };

  // Step 2: Select Brand
  const handleSelectMarca = (mrc: any) => {
    withViewTransition(() => {
      setSelectedMarca(mrc);
      setMotionDir('forward');
      setSurveyStep(3);
    });
  };

  // Dynamic filter for Step 3 products based on Family and Brand selected
  const filteredProducts = produtos.filter(
    (p) => p.familia_id === selectedFamilia?.id && p.marca_id === selectedMarca?.id
  );

  // Dynamic filter for Step 2 brands based on selected Family having at least one active product
  const availableMarcas = marcas.filter(m => 
    produtos.some(p => p.marca_id === m.id && p.familia_id === selectedFamilia?.id)
  );

  // Auto-select first product if any
  useEffect(() => {
    if (surveyStep === 3 && filteredProducts.length > 0) {
      setSelectedProdutoId(filteredProducts[0].id);
    } else {
      setSelectedProdutoId('');
    }
  }, [surveyStep, selectedFamilia, selectedMarca]);

  // Add Item to basket
  const handleAddToBasket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProdutoId) {
      toast.error('Nenhum produto selecionado para esta marca/família.');
      return;
    }

    const targetProd = produtos.find(p => p.id === selectedProdutoId);
    if (!targetProd) return;

    const estNum = parseInt(estoque, 10);
    if (isNaN(estNum) || estNum < 0) {
      toast.error('Estoque deve ser um número inteiro válido (>= 0).');
      return;
    }

    // Parse price fields, supporting optional inputs (empty string = null)
    let pUni: number | null = null;
    if (precoUnidade.trim()) {
      const parsed = parseFloat(precoUnidade.trim().replace(',', '.'));
      if (isNaN(parsed) || parsed < 0) {
        toast.error('Preço Unidade inválido.');
        return;
      }
      pUni = parsed;
    }

    let pVarejo: number | null = null;
    if (precoCaixaVarejo.trim()) {
      const parsed = parseFloat(precoCaixaVarejo.trim().replace(',', '.'));
      if (isNaN(parsed) || parsed < 0) {
        toast.error('Preço Caixa Varejo inválido.');
        return;
      }
      pVarejo = parsed;
    }

    let pAtacado: number | null = null;
    if (precoCaixaAtacado.trim()) {
      const parsed = parseFloat(precoCaixaAtacado.trim().replace(',', '.'));
      if (isNaN(parsed) || parsed < 0) {
        toast.error('Preço Caixa Atacado inválido.');
        return;
      }
      pAtacado = parsed;
    }

    // Must have at least one price filled
    if (pUni === null && pVarejo === null && pAtacado === null) {
      toast.error('Preencha pelo menos um preço: unidade, caixa varejo ou caixa atacado.');
      return;
    }

    const newItem: ColetaItem = {
      produtoId: targetProd.id,
      produtoNome: targetProd.nome,
      familiaNome: selectedFamilia.nome,
      marcaNome: selectedMarca.nome,
      estoque: estNum,
      unidadeMedida,
      precoUnidade: pUni,
      precoCaixaVarejo: pVarejo,
      precoCaixaAtacado: pAtacado,
      observacao: observacao.trim()
    };

    // Push item to basket state
    setBasket([...basket, newItem]);

    // Reset steps and variables for next item
    setSelectedFamilia(null);
    setSelectedMarca(null);
    setSelectedProdutoId('');
    setEstoque('');
    setUnidadeMedida('Caixa');
    setPrecoUnidade('');
    setPrecoCaixaVarejo('');
    setPrecoCaixaAtacado('');
    setObservacao('');
    
    // Go back to step 1 to select next item
    withViewTransition(() => {
      setMotionDir('back');
      setSurveyStep(1);
    });
  };

  // Remove item from basket
  const handleRemoveFromBasket = (idx: number) => {
    setBasket(basket.filter((_, i) => i !== idx));
  };

  // Finalize survey and push to Supabase (offline-first)
  const handleFinalizeSurvey = async () => {
    if (basket.length === 0) {
      toast.error('Adicione pelo menos um produto antes de finalizar a pesquisa.');
      return;
    }

    if (!clientFound || !profile) return;

    const localSurveyId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const surveyPayload = {
      id: localSurveyId,
      usuario_id: profile.id,
      cliente_id: clientFound.id,
      cliente_nome: clientFound.nome_cliente,
      cliente_codigo: clientFound.codigo_cliente,
      cliente_canal: clientFound.canal,
      cliente_subcanal: clientFound.subcanal,
      latitude: gpsData.latitude,
      longitude: gpsData.longitude,
      gps_precisao: gpsData.precisao,
      data_hora: new Date().toISOString(),
      itens: basket.map(item => ({
        produto_id: item.produtoId,
        produto_nome: item.produtoNome,
        estoque: item.estoque,
        unidade_medida: item.unidadeMedida,
        preco_unidade: item.precoUnidade,
        preco_caixa_varejo: item.precoCaixaVarejo,
        preco_caixa_atacado: item.precoCaixaAtacado,
        observacao: item.observacao || null
      }))
    };

    // If offline, save locally
    if (!navigator.onLine) {
      const saved = await savePendingSurveyLocally(surveyPayload);
      if (!saved) {
        toast.error('Não foi possível salvar a pesquisa neste aparelho. Tente novamente.');
        return;
      }
      toast.success('Pesquisa salva offline');
      withViewTransition(() => {
        setMotionDir('forward');
        setPhase('sucesso');
        setOfflineSuccess(true);
      });
      return;
    }

    try {
      setLoadingSubmit(true);

      // 1. Create main research header
      const { data: pesquisaObj, error: pError } = await supabase
        .from('pesquisas')
        .insert({
          usuario_id: profile.id,
          cliente_id: clientFound.id,
          latitude: gpsData.latitude,
          longitude: gpsData.longitude,
          gps_precisao: gpsData.precisao
        })
        .select()
        .single();

      if (pError) throw pError;

      // 2. Map items to relational structure
      const itemsToInsert = basket.map((item) => ({
        pesquisa_id: pesquisaObj.id,
        produto_id: item.produtoId,
        estoque: item.estoque,
        unidade_medida: item.unidadeMedida,
        preco_unidade: item.precoUnidade,
        preco_caixa_varejo: item.precoCaixaVarejo,
        preco_caixa_atacado: item.precoCaixaAtacado,
        observacao: item.observacao || null
      }));

      // 3. Batch insert items
      const { error: iError } = await supabase
        .from('pesquisa_itens')
        .insert(itemsToInsert);

      if (iError) throw iError;

      withViewTransition(() => {
        setOfflineSuccess(false);
        setMotionDir('forward');
        setPhase('sucesso');
      });
    } catch (err: any) {
      console.warn('Falha ao enviar para o servidor, salvando offline como backup:', err);
      const saved = await savePendingSurveyLocally(surveyPayload);
      if (!saved) {
        toast.error('Não foi possível enviar nem salvar a pesquisa neste aparelho. Tente novamente.');
        return;
      }
      toast.success('Pesquisa salva offline');
      withViewTransition(() => {
        setOfflineSuccess(true);
        setMotionDir('forward');
        setPhase('sucesso');
      });
    } finally {
      setLoadingSubmit(false);
    }
  };

  // Reset all states and start again
  const handleReset = () => {
    setClientFound(null);
    setBasket([]);
    setSelectedFamilia(null);
    setSelectedMarca(null);
    setSelectedProdutoId('');
    setEstoque('');
    setUnidadeMedida('Caixa');
    setPrecoUnidade('');
    setPrecoCaixaVarejo('');
    setPrecoCaixaAtacado('');
    setObservacao('');
    setSurveyStep(1);
    setOfflineSuccess(false);
    setGpsData({ latitude: null, longitude: null, precisao: null });
    setGpsStatusMsg(null);
    withViewTransition(() => {
      setMotionDir('back');
      setPhase('buscar_cliente');
    });
  };

  // Load History from Supabase
  const loadHistory = async () => {
    if (!profile) return;
    setLoadingHistory(true);
    try {
      const startISO = new Date(startDate + 'T00:00:00').toISOString();
      const endISO = new Date(endDate + 'T23:59:59').toISOString();

      const { data, error } = await supabase
        .from('pesquisas')
        .select(`
          *,
          clientes (id, nome_cliente, codigo_cliente, canal, subcanal),
          pesquisa_itens (
            *,
            produtos (id, nome)
          )
        `)
        .eq('usuario_id', profile.id)
        .gte('data_hora', startISO)
        .lte('data_hora', endISO)
        .order('data_hora', { ascending: false });

      if (error) throw error;
      setHistoryList(data || []);
    } catch (err) {
      console.error('Error loading history:', err);
      toast.error('Erro ao carregar histórico.');
    } finally {
      setLoadingHistory(false);
    }
  };

  // Reload history automatically if date filter changes
  useEffect(() => {
    if (activeSubTab === 'historico') {
      loadHistory();
    }
  }, [startDate, endDate, activeSubTab]);

  const openSubTab = (next: typeof activeSubTab) => {
    if (next === activeSubTab) {
      if (next === 'nova' && phase === 'buscar_cliente' && (telaInicio || clientFound)) {
        setClientFound(null);
        fecharTelaInicio();
      }
      return;
    }
    const order = ['nova', 'historico', 'pendentes'];
    withViewTransition(() => {
      setMotionDir(order.indexOf(next) > order.indexOf(activeSubTab) ? 'forward' : 'back');
      setActiveSubTab(next);
    });
    window.scrollTo({ top: 0 });
  };

  const navItems = [
    { id: 'nova', label: 'Pesquisa', icon: <ClipboardPlus size={22} />, count: 0 },
    { id: 'historico', label: 'Histórico', icon: <History size={22} />, count: 0 },
    { id: 'pendentes', label: 'Pendentes', icon: <CloudUpload size={22} />, count: pendingCount },
  ] as const;

  const clienteSelecionado = clientFound && (
    <div className="card animate-fade" style={{ padding: '24px' }}>
      <h4 className="text-secondary text-xs font-semibold" style={{ letterSpacing: '0.05em', marginBottom: '10px' }}>
        Cliente Selecionado
      </h4>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px' }}>
        <div style={{ fontSize: '1.3rem', fontWeight: '800', lineHeight: 1.25, color: 'var(--text-primary)' }}>{clientFound.nome_cliente}</div>
        <div className="text-sm text-secondary" style={{ fontWeight: '500' }}>
          Código: <span className="font-bold text-primary-color" style={{ fontSize: '1rem' }}>{clientFound.codigo_cliente}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
          <span className="badge badge-admin">{clientFound.canal}</span>
          <span className="badge badge-vendedor">{clientFound.subcanal}</span>
          {clientFound.zona && <span className="badge">{clientFound.zona}</span>}
          {clientFound.dia_visita && <span className="badge">{clientFound.dia_visita}</span>}
          {pesquisadosNoMes.has(clientFound.id) && <span className="badge badge-propria">Pesquisado neste mês</span>}
        </div>
      </div>
      <button onClick={startSurvey} className="btn btn-primary" style={{ height: '50px' }} disabled={loadingSubmit}>
        {loadingSubmit ? (
          <>
            <RefreshCw className="spin" size={18} />
            Iniciando...
          </>
        ) : 'Iniciar pesquisa'}
      </button>
    </div>
  );

  return (
    <>
    <div className="app-container" style={{ position: 'relative', overflowX: 'clip' }}>
      {(loadingSubmit || isSyncing) && (
        <div className="sending-bar" role="status" aria-live="polite" aria-label={syncStatus || 'Enviando dados'} />
      )}

      <header className="seller-header">
        <img src="/img/logo-guaracamp.png" alt="Guaracamp" width={360} height={247} />
        <div className="seller-header-name">
          <h2>{profile?.nome}</h2>
          <span>{profile?.canal || 'Vendedor'}</span>
        </div>
        <AccountMenu
          name={profile?.nome}
          detail={['Vendedor', profile?.canal].filter(Boolean).join(', ')}
          onChangePassword={() => setShowPasswordModal(true)}
          onSignOut={signOut}
        />
      </header>

      {(pendingCount > 0 || isSyncing) && activeSubTab !== 'pendentes' && (
        <button type="button" className="notice" onClick={() => openSubTab('pendentes')}>
          <CloudUpload size={20} aria-hidden="true" />
          <span>{isSyncing ? 'Enviando pesquisas pendentes...' : `${pendingCount} ${pendingCount === 1 ? 'pesquisa aguardando' : 'pesquisas aguardando'} envio`}</span>
        </button>
      )}

      {activeSubTab === 'nova' && (
        <div className="nova-pesquisa" style={{ position: 'relative', zIndex: 5 }}>
          {/* PHASE 1: SEARCH CUSTOMER */}
          {phase === 'buscar_cliente' && telaInicio !== null && (
            <div key={clientFound ? 'cliente' : telaInicio} className={screenClass}>
              {clientFound ? (
                <>
                  <TelaTopo titulo="Cliente" onVoltar={soltarCliente} />
                  {clienteSelecionado}
                </>
              ) : telaInicio === 'dia' ? (
                <ClientesLista
                  titulo="Clientes do Dia"
                  detalhe={diaAgenda ? `${diaAgenda.nome} · ${contarFeitos(clientesDoDia)} de ${clientesDoDia.length} pesquisados no mês` : nomeDoDia(hoje)}
                  clientes={clientesDoDia}
                  pesquisados={pesquisadosNoMes}
                  vazio={diaAgenda ? `Nenhum cliente da sua carteira está em ${diaAgenda.nome}.` : 'O administrador ainda não informou se estamos na semana 1 ou 2.'}
                  onEscolher={escolherCliente}
                  onVoltar={fecharTelaInicio}
                />
              ) : telaInicio === 'carteira' ? (
                <ClientesLista
                  titulo="Carteira completa"
                  detalhe={`${contarFeitos(carteira)} de ${carteira.length} pesquisados no mês`}
                  clientes={carteira}
                  pesquisados={pesquisadosNoMes}
                  vazio="Nenhum cliente na sua carteira."
                  onEscolher={escolherCliente}
                  onVoltar={fecharTelaInicio}
                />
              ) : (
                <Suspense fallback={<SkeletonList rows={4} />}>
                  {telaInicio === 'mensagens' && profile && (
                    <Mensagens usuarioId={profile.id} caixa={caixa} abrirId={responderId} onVoltar={fecharTelaInicio} />
                  )}
                  {telaInicio === 'resumo' && profile && (
                    <ResumoMes usuarioId={profile.id} carteiraAtual={carteira.length} pendentes={pendingList} onVoltar={fecharTelaInicio} />
                  )}
                </Suspense>
              )}
            </div>
          )}

          {phase === 'buscar_cliente' && telaInicio === null && (
            <div key="buscar" className={screenClass}>
              {clientFound ? (
                <>
                  <TelaTopo titulo="Cliente" onVoltar={soltarCliente} />
                  {clienteSelecionado}
                </>
              ) : (
                <>
                  <InicioVendedor
                    carregando={!clientesSalvos || visitasSalvas === undefined}
                    carteira={{ total: carteira.length, feitos: contarFeitos(carteira) }}
                    dia={{ total: clientesDoDia.length, feitos: contarFeitos(clientesDoDia) }}
                    nomeDia={diaAgenda?.nome ?? nomeDoDia(hoje)}
                    semanaDefinida={diaAgenda !== null}
                    nomeMes={nomeDoMes(mesAtual)}
                    naoLidas={caixa.naoLidas.length}
                    onAbrir={abrirTelaInicio}
                  />
                  {uniqueCarteiras(profile?.carteiras || []).length === 0 && (
                    <p className="notice">Nenhuma carteira foi liberada para o seu usuário. Peça ao administrador para marcar as zonas que você atende.</p>
                  )}
                </>
              )}
            </div>
          )}

          {/* PHASE 2: FILL RESEARCH */}
          {phase === 'pesquisando' && clientFound && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* Client Header Info Banner */}
              <div 
                className="glass-panel" 
                style={{ 
                  padding: '14px 18px', 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  borderRadius: 'var(--border-radius-md)',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                <div>
                  <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-primary)' }}>{clientFound.nome_cliente}</div>
                  <div className="text-xs text-secondary font-semibold">Cód: {clientFound.codigo_cliente}</div>
                </div>
                
                {/* GPS HUD */}
                <div 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '6px', 
                    fontSize: '0.75rem',
                    padding: '4px 10px',
                    borderRadius: 'var(--border-radius-full)',
                    backgroundColor: 'var(--bg-tertiary)',
                    fontWeight: '600'
                  }} 
                  className={gpsLoading ? 'text-secondary' : gpsData.latitude ? 'text-success' : 'text-danger'}
                >
                  <MapPin size={12} className={gpsLoading ? 'spin' : ''} />
                  <span>{gpsStatusMsg || 'Sem GPS'}</span>
                  {!gpsLoading && !gpsData.latitude && (
                    <button 
                      onClick={captureGps} 
                      style={{ 
                        background: 'none', 
                        border: 'none', 
                        color: 'var(--primary)', 
                        textDecoration: 'underline', 
                        minHeight: 'var(--touch-min)',
                        cursor: 'pointer', 
                        marginLeft: '4px',
                        fontSize: '0.75rem',
                        fontWeight: '700' 
                      }}
                    >
                      Recapturar
                    </button>
                  )}
                </div>
              </div>

              <ol className="steps" aria-label="Etapas da pesquisa">
                {['Família', 'Marca', 'Produto'].map((label, index) => (
                  <li
                    key={label}
                    className={surveyStep === index + 1 ? 'is-current' : surveyStep > index + 1 ? 'is-done' : ''}
                    aria-current={surveyStep === index + 1 ? 'step' : undefined}
                  >
                    {label}
                  </li>
                ))}
              </ol>

              {/* STEP 1: SELECT FAMILY */}
              {surveyStep === 1 && (
                <div key="passo-1" className={screenClass}>
                  <h3 style={{ fontSize: '1.1rem', marginBottom: '14px', textAlign: 'center', fontWeight: '700' }}>Escolha a família</h3>
                  {familias.length === 0 ? (
                    <div className="card text-center py-4 text-secondary">Nenhuma família cadastrada.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {familias.map((fam) => (
                        <button 
                          key={fam.id} 
                          onClick={() => handleSelectFamilia(fam)} 
                          className="btn btn-secondary card-interactive" 
                          style={{ 
                            height: '56px', 
                            justifyContent: 'flex-start', 
                            paddingLeft: '20px',
                            fontWeight: '700',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-secondary)'
                          }}
                        >
                          <span style={{ color: 'var(--text-primary)' }}>{fam.nome}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: SELECT BRAND */}
              {surveyStep === 2 && (
                <div key="passo-2" className={screenClass}>
                  <h3 style={{ fontSize: '1.1rem', marginBottom: '4px', textAlign: 'center', fontWeight: '700' }}>Escolha a marca</h3>
                  <p className="text-center text-xs text-secondary mb-4" style={{ fontWeight: '500' }}>
                    Família selecionada: <span className="font-bold text-primary-color">{selectedFamilia?.nome}</span>
                  </p>
                  {availableMarcas.length === 0 ? (
                    <div className="card text-center py-4 text-secondary">Não há marcas cadastradas nesta família.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {availableMarcas.map((mrc) => (
                        <button 
                          key={mrc.id} 
                          onClick={() => handleSelectMarca(mrc)} 
                          className="btn btn-secondary card-interactive" 
                          style={{ 
                            height: '56px', 
                            justifyContent: 'space-between', 
                            paddingLeft: '20px', 
                            paddingRight: '20px',
                            fontWeight: '700',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-secondary)'
                          }}
                        >
                          <span style={{ color: 'var(--text-primary)' }}>{mrc.nome}</span>
                          <span className={`badge ${mrc.eh_concorrente ? 'badge-concorrente' : 'badge-propria'}`} style={{ fontSize: '0.65rem' }}>
                            {mrc.eh_concorrente ? 'Concorrente' : 'Própria'}
                          </span>
                        </button>
                      ))}
                      <button onClick={() => withViewTransition(() => { setMotionDir('back'); setSurveyStep(1); })} className="btn btn-text text-center mt-4" style={{ fontWeight: '700' }}>
                        Voltar para Famílias
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 3: SELECT PRODUCT & VALUES */}
              {surveyStep === 3 && (
                <div key="passo-3" className={`card ${screenClass}`} style={{ padding: '24px' }}>
                  <h3 style={{ fontSize: '1.1rem', marginBottom: '2px', textAlign: 'center', fontWeight: '700' }}>Dados do produto</h3>
                  <p className="text-center text-xs text-secondary mb-4" style={{ fontWeight: '600' }}>
                    {selectedFamilia?.nome} · <span className="text-primary-color">{selectedMarca?.nome}</span>
                  </p>

                  {filteredProducts.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '16px' }}>
                      <p className="text-secondary text-sm mb-4">Nenhum produto cadastrado para esta seleção.</p>
                      <button type="button" onClick={() => withViewTransition(() => { setMotionDir('back'); setSurveyStep(2); })} className="btn btn-secondary">
                        Voltar para Marcas
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleAddToBasket} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      
                      {/* Select Product Dropdown */}
                      <div className="form-group">
                        <label className="form-label">Nome do Produto</label>
                        <select 
                          className="input-field" 
                          value={selectedProdutoId} 
                          onChange={(e) => setSelectedProdutoId(e.target.value)}
                          required
                        >
                          {filteredProducts.map((p) => (
                            <option key={p.id} value={p.id}>{p.nome}</option>
                          ))}
                        </select>
                      </div>

                      {/* Estoque Field with Unit Type */}
                      <div className="grid-2">
                        <div className="form-group">
                          <label className="form-label">Estoque Coletado</label>
                          <input 
                            type="number" 
                            inputMode="numeric" 
                            pattern="[0-9]*"
                            className="input-field" 
                            placeholder="Qtd."
                            value={estoque}
                            onChange={(e) => setEstoque(e.target.value)}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Unidade de Medida</label>
                          <div style={{ display: 'flex', gap: '6px', height: '48px' }}>
                            <button
                              type="button"
                              onClick={() => setUnidadeMedida('Caixa')}
                              className="btn"
                              style={{
                                flex: 1,
                                minHeight: 'auto',
                                height: '100%',
                                padding: 0,
                                fontSize: '0.85rem',
                                fontWeight: '700',
                                backgroundColor: unidadeMedida === 'Caixa' ? 'var(--primary-fill)' : 'var(--bg-tertiary)',
                                color: unidadeMedida === 'Caixa' ? 'var(--on-primary)' : 'var(--text-secondary)',
                                border: unidadeMedida === 'Caixa' ? 'none' : '1px solid var(--border-color)',
                                borderRadius: 'var(--border-radius-md)'
                              }}
                            >
                              Caixa
                            </button>
                            <button
                              type="button"
                              onClick={() => setUnidadeMedida('Palete')}
                              className="btn"
                              style={{
                                flex: 1,
                                minHeight: 'auto',
                                height: '100%',
                                padding: 0,
                                fontSize: '0.85rem',
                                fontWeight: '700',
                                backgroundColor: unidadeMedida === 'Palete' ? 'var(--primary-fill)' : 'var(--bg-tertiary)',
                                color: unidadeMedida === 'Palete' ? 'var(--on-primary)' : 'var(--text-secondary)',
                                border: unidadeMedida === 'Palete' ? 'none' : '1px solid var(--border-color)',
                                borderRadius: 'var(--border-radius-md)'
                              }}
                            >
                              Palete
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Prices Fields */}
                      <div className="grid-2">
                        <div className="form-group">
                          <label className="form-label">Preço Unitário (R$)</label>
                          <input 
                            type="text" 
                            inputMode="decimal"
                            className="input-field" 
                            placeholder="0,00"
                            value={precoUnidade}
                            onChange={(e) => setPrecoUnidade(e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Preço Caixa Varejo (R$)</label>
                          <input 
                            type="text" 
                            inputMode="decimal"
                            className="input-field" 
                            placeholder="0,00"
                            value={precoCaixaVarejo}
                            onChange={(e) => setPrecoCaixaVarejo(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Preço Caixa Atacado (R$)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          className="input-field" 
                          placeholder="0,00"
                          value={precoCaixaAtacado}
                          onChange={(e) => setPrecoCaixaAtacado(e.target.value)}
                        />
                      </div>

                      {/* Observação Field */}
                      <div className="form-group">
                        <label className="form-label">Observação / Nota</label>
                        <textarea 
                          className="input-field" 
                          placeholder="Ex: Em promoção, ruptura de estoque..."
                          value={observacao}
                          onChange={(e) => setObservacao(e.target.value)}
                          style={{ minHeight: '60px', resize: 'vertical' }}
                        />
                      </div>

                      <div className="grid-2" style={{ marginTop: '10px' }}>
                        <button type="button" onClick={() => withViewTransition(() => { setMotionDir('back'); setSurveyStep(2); })} className="btn btn-secondary">
                          Voltar
                        </button>
                        <button type="submit" className="btn btn-primary" >
                          Adicionar Item
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* BASKET DISPLAY */}
              <div className="card" style={{ padding: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ShoppingCart size={18} color="var(--primary)" />
                    <h3 style={{ fontSize: '1.05rem', fontWeight: '700' }}>Produtos Lançados ({basket.length})</h3>
                  </div>
                </div>
                
                {basket.length === 0 ? (
                  <p className="text-muted text-sm text-center py-4" style={{ fontWeight: '500' }}>Nenhum produto adicionado nesta visita.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto', marginBottom: '18px' }}>
                    {basket.map((item, idx) => (
                      <div 
                        key={idx} 
                        style={{ 
                          display: 'flex', 
                          justifyContent: 'space-between', 
                          alignItems: 'flex-start', 
                          padding: '12px', 
                          backgroundColor: 'var(--bg-tertiary)', 
                          borderRadius: 'var(--border-radius-md)', 
                          border: '1px solid var(--border-color)', 
                          animation: 'fadeIn var(--transition-fast) forwards' 
                        }}
                      >
                        <div style={{ flex: 1, paddingRight: '8px' }}>
                          <div className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>{item.produtoNome}</div>
                          <div className="text-xs text-secondary" style={{ marginTop: '3px', fontWeight: '500' }}>
                            Est: <span className="font-bold text-primary-color">{item.estoque}</span> {item.unidadeMedida === 'Caixa' ? 'cx' : 'pal'} | 
                            U: {item.precoUnidade !== null ? `R$${item.precoUnidade.toFixed(2)}` : '-'} | 
                            V: {item.precoCaixaVarejo !== null ? `R$${item.precoCaixaVarejo.toFixed(2)}` : '-'} | 
                            A: {item.precoCaixaAtacado !== null ? `R$${item.precoCaixaAtacado.toFixed(2)}` : '-'}
                          </div>
                          {item.observacao && <div className="text-xs text-muted" style={{ fontStyle: 'italic', marginTop: '4px', opacity: 0.8 }}>Obs: {item.observacao}</div>}
                        </div>
                        <button 
                          onClick={() => handleRemoveFromBasket(idx)} 
                          className="icon-action is-danger"
                          title="Remover produto"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {basket.length > 0 && (
                  <button 
                    type="button" 
                    onClick={handleFinalizeSurvey} 
                    className="btn btn-primary btn-success" 
                    disabled={loadingSubmit}
                    style={{ height: '52px' }}
                  >
                    {loadingSubmit ? (
                      <>
                        <RefreshCw className="spin" size={18} />
                        Salvando Pesquisa...
                      </>
                    ) : 'Finalizar e enviar'}
                  </button>
                )}
              </div>

            </div>
          )}

          {/* PHASE 3: SUCCESS BUBBLE */}
          {phase === 'sucesso' && (
            <div 
              className={`card text-center ${screenClass}`} 
              style={{ 
                padding: '36px 20px', 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                justifyContent: 'center', 
                gap: '24px',
                border: '1px solid var(--border-color)' 
              }}
            >
              <div 
                style={{
                  width: '72px',
                  height: '72px',
                  borderRadius: '50%',
                  backgroundColor: offlineSuccess ? 'var(--warning-light)' : 'var(--success-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: offlineSuccess ? 'var(--warning)' : 'var(--success)'
                }}
              >
                <CheckCircle2 size={44} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.5rem', marginBottom: '8px', fontWeight: '800' }}>
                  {offlineSuccess ? 'Visita Salva Offline!' : 'Visita Finalizada!'}
                </h2>
                <p className="text-secondary text-sm" style={{ lineHeight: '1.5', maxWidth: '320px', margin: '0 auto', fontWeight: '500' }}>
                  {offlineSuccess 
                    ? 'Dados salvos localmente. A pesquisa será enviada automaticamente quando detectar conexão de rede.' 
                    : 'Pesquisa registrada com sucesso no banco de dados Guaracamp.'}
                </p>
              </div>
              
              <button 
                onClick={handleReset} 
                className="btn btn-primary" 
                style={{ width: '80%', height: '48px', marginTop: '8px' }}
              >
                Nova Pesquisa
              </button>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'historico' && (
        <div style={{ position: 'relative', zIndex: 5 }}>
          {selectedSurveyDetails ? (
            <div key="historico-detalhe" className={screenClass}>
              {/* Details Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                <button 
                  onClick={() => { setMotionDir('back'); setSelectedSurveyDetails(null); }} 
                  className="btn btn-secondary" 
                  style={{ width: 'auto', minHeight: 'auto', padding: '8px 16px', fontSize: '0.85rem', fontWeight: '700', borderRadius: 'var(--border-radius-full)' }}
                >
                  ← Voltar
                </button>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: '600' }}>
                  {new Date(selectedSurveyDetails.data_hora).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </span>
              </div>

              {/* Client details card */}
              <div className="card" style={{ padding: '20px' }}>
                <h4 style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '6px', letterSpacing: '0.05em', fontWeight: '700' }}>
                  Estabelecimento
                </h4>
                <h3 style={{ fontSize: '1.25rem', marginBottom: '6px', fontWeight: '800', color: 'var(--text-primary)' }}>
                  {selectedSurveyDetails.clientes?.nome_cliente || 'Cliente Sem Nome'}
                </h3>
                <p className="text-sm text-secondary" style={{ marginBottom: '10px', fontWeight: '500' }}>
                  Código: <span className="font-bold text-primary-color">{selectedSurveyDetails.clientes?.codigo_cliente || 'N/A'}</span>
                </p>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                  <span className="badge badge-admin">{selectedSurveyDetails.clientes?.canal || 'Sem Canal'}</span>
                  <span className="badge badge-vendedor">{selectedSurveyDetails.clientes?.subcanal || 'Sem Subcanal'}</span>
                </div>

                {/* GPS Metadata */}
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '8px', 
                  fontSize: '0.8rem', 
                  color: selectedSurveyDetails.latitude ? 'var(--success)' : 'var(--text-muted)',
                  borderTop: '1px solid var(--border-color)',
                  paddingTop: '12px',
                  marginTop: '12px',
                  fontWeight: '500'
                }}>
                  <MapPin size={15} />
                  {selectedSurveyDetails.latitude ? (
                    <span>
                      GPS: {selectedSurveyDetails.latitude.toFixed(5)}, {selectedSurveyDetails.longitude.toFixed(5)}{' '}
                      {selectedSurveyDetails.gps_precisao ? `(± ${Math.round(selectedSurveyDetails.gps_precisao)}m)` : ''}
                    </span>
                  ) : (
                    <span>Sem coordenadas geográficas registradas</span>
                  )}
                </div>
              </div>

              {/* Collected Products list */}
              <h3 style={{ fontSize: '1.05rem', marginBottom: '12px', paddingLeft: '4px', fontWeight: '700' }}>
                Produtos Coletados ({selectedSurveyDetails.pesquisa_itens?.length || 0})
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {(!selectedSurveyDetails.pesquisa_itens || selectedSurveyDetails.pesquisa_itens.length === 0) ? (
                  <div className="card text-center py-4 text-secondary">Nenhum produto registrado.</div>
                ) : (
                  selectedSurveyDetails.pesquisa_itens.map((item: any, idx: number) => (
                    <div key={idx} className="card" style={{ marginBottom: 0, padding: '16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                        <h4 style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                          {item.produtos?.nome || 'Produto Indefinido'}
                        </h4>
                        <span className="badge badge-vendedor" style={{ fontSize: '0.65rem' }}>
                          {item.unidade_medida || 'Caixa'}
                        </span>
                      </div>

                      <div style={{ 
                        display: 'grid', 
                        gridTemplateColumns: '1fr 1fr', 
                        gap: '10px 14px', 
                        fontSize: '0.85rem', 
                        color: 'var(--text-secondary)',
                        backgroundColor: 'var(--bg-tertiary)',
                        padding: '12px 14px',
                        borderRadius: 'var(--border-radius-md)',
                        border: '1px solid var(--border-color)',
                        fontWeight: '500'
                      }}>
                        <div>
                          <strong>Estoque:</strong> <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>{item.estoque}</span>
                        </div>
                        <div>
                          <strong>Preço Uni:</strong> <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>{item.preco_unidade !== null ? `R$ ${item.preco_unidade.toFixed(2)}` : '-'}</span>
                        </div>
                        <div>
                          <strong>Varejo (Cx):</strong> <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>{item.preco_caixa_varejo !== null ? `R$ ${item.preco_caixa_varejo.toFixed(2)}` : '-'}</span>
                        </div>
                        <div>
                          <strong>Atacado (Cx):</strong> <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>{item.preco_caixa_atacado !== null ? `R$ ${item.preco_caixa_atacado.toFixed(2)}` : '-'}</span>
                        </div>
                      </div>

                      {item.observacao && (
                        <div style={{ 
                          marginTop: '10px', 
                          fontSize: '0.8rem', 
                          color: 'var(--text-secondary)', 
                          fontStyle: 'italic',
                          backgroundColor: 'var(--bg-tertiary)',
                          padding: '8px 12px',
                          borderRadius: 'var(--border-radius-sm)',
                          borderLeft: 'none'
                        }}>
                          Obs: {item.observacao}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div key="historico-lista" className={screenClass}>
              {/* Filters Card */}
              <div className="card" style={{ padding: '20px' }}>
                <h3 style={{ fontSize: '1.05rem', marginBottom: '14px', fontWeight: '700' }}>Filtro de Período</h3>
                <div className="grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Data Inicial</label>
                    <input
                      type="date"
                      className="input-field"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      style={{ height: '44px', padding: '8px 12px' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Data Final</label>
                    <input
                      type="date"
                      className="input-field"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      style={{ height: '44px', padding: '8px 12px' }}
                    />
                  </div>
                </div>
              </div>

              <div className="kpis">
                <div>
                  <strong>{historyList.length}</strong>
                  <span>{historyList.length === 1 ? 'visita feita' : 'visitas feitas'}</span>
                </div>
                <div>
                  <strong>{historyList.reduce((acc, s) => acc + (s.pesquisa_itens?.length || 0), 0)}</strong>
                  <span>itens coletados</span>
                </div>
              </div>

              {/* Survey List */}
              <h3 style={{ fontSize: '1.05rem', marginBottom: '12px', paddingLeft: '4px', fontWeight: '700' }}>
                Pesquisas Salvas
              </h3>

              {loadingHistory ? (
                <SkeletonList rows={4} />
              ) : historyList.length === 0 ? (
                <div className="card text-center py-5 text-secondary" style={{ color: 'var(--text-muted)', fontWeight: '500' }}>
                  Nenhuma pesquisa encontrada neste período.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {historyList.map((survey) => (
                    <div
                      key={survey.id}
                      onClick={() => withViewTransition(() => { setMotionDir('forward'); setSelectedSurveyDetails(survey); })}
                      className="card card-interactive animate-fade"
                      style={{ 
                        marginBottom: 0, 
                        display: 'flex', 
                        flexDirection: 'column', 
                        gap: '10px', 
                        padding: '16px', 
                        textAlign: 'left'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>
                          {new Date(survey.data_hora).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span className="badge badge-vendedor" style={{ fontSize: '0.65rem', padding: '2px 6px' }}>
                            {survey.pesquisa_itens?.length || 0} itens
                          </span>
                          {survey.latitude ? (
                            <MapPin size={13} className="text-success" />
                          ) : (
                            <MapPin size={13} className="text-muted" style={{ opacity: 0.5 }} />
                          )}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1.3 }}>
                          {survey.clientes?.nome_cliente || 'Cliente Sem Nome'}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px', fontWeight: '500' }}>
                          Código: {survey.clientes?.codigo_cliente || 'N/A'}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                        <span className="badge badge-admin" style={{ fontSize: '0.65rem', padding: '1px 6px' }}>
                          {survey.clientes?.canal || 'Sem Canal'}
                        </span>
                        <span className="badge badge-gerente" style={{ fontSize: '0.65rem', padding: '1px 6px', backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}>
                          {survey.clientes?.subcanal || 'Sem Subcanal'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'pendentes' && (
        <div className={screenClass} style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative', zIndex: 5 }}>
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '8px', fontWeight: '700' }}>Pesquisas Pendentes</h3>
            <p className="text-secondary text-xs" style={{ marginBottom: '18px', lineHeight: '1.5', fontWeight: '500' }}>
              Registros guardados na memória do celular por falta de sinal. Elas sobem automaticamente ao detectar internet, ou clique abaixo para forçar o sincronismo.
            </p>

            {pendingList.length > 0 && (
              <button 
                onClick={syncPendingSurveys} 
                className="btn btn-primary"
                disabled={isSyncing}
                style={{ height: '48px', marginBottom: '4px' }}
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="spin" size={18} />
                    Sincronizando...
                  </>
                ) : (
                  'Sincronizar Todas no Servidor'
                )}
              </button>
            )}
            
            {syncStatus && (
              <div className="text-xs text-secondary font-semibold text-center" style={{ marginTop: '10px' }}>
                {syncStatus}
              </div>
            )}
          </div>

          <h4 style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--text-secondary)', paddingLeft: '4px' }}>
            Fila de Envio ({pendingList.length})
          </h4>

          {pendingList.length === 0 ? (
            <div className="card text-center py-5 text-secondary" style={{ fontWeight: '500' }}>
              Nenhuma pesquisa offline pendente no momento.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {pendingList.map((survey) => (
                <div 
                  key={survey.id} 
                  className="card"
                  style={{ marginBottom: 0, padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>
                      {new Date(survey.data_hora).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                    <span className="badge badge-concorrente" style={{ fontSize: '0.65rem' }}>
                      Aguardando Sinal
                    </span>
                  </div>

                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)' }}>{survey.cliente_nome}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px', fontWeight: '500' }}>
                      Cód: {survey.cliente_codigo} | {survey.cliente_canal}
                    </div>
                  </div>

                  <div style={{ 
                    borderTop: '1px solid var(--border-color)', 
                    paddingTop: '10px', 
                    marginTop: '4px',
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    fontWeight: '500'
                  }}>
                    <strong>Produtos da visita:</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                      {survey.itens.map((item: any, i: number) => (
                        <span 
                          key={i} 
                          className="badge badge-vendedor" 
                          style={{ 
                            fontSize: '0.65rem', 
                            backgroundColor: 'var(--bg-tertiary)', 
                            border: '1px solid var(--border-color)', 
                            color: 'var(--text-primary)',
                            padding: '2px 8px' 
                          }}
                        >
                          {item.produto_nome} ({item.estoque})
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PASSWORD UPDATE MODAL */}
      {showPasswordModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'var(--scrim)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: '16px',
          animation: 'fadeIn var(--transition-fast) forwards'
        }}>
          <div className="card glass-panel" style={{ width: '100%', maxWidth: '380px', margin: 0, padding: '24px', border: '1px solid var(--border-color)', textAlign: 'left', boxShadow: 'var(--glass-shadow)' }}>
            <h3 style={{ fontSize: '1.25rem', marginBottom: '18px', color: 'var(--text-primary)', fontWeight: '800' }}>
              Alterar Senha
            </h3>
            <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Nova Senha (Mín. 6 caract.)</label>
                <input
                  type="password"
                  className="input-field"
                  placeholder="Digite sua nova senha"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  disabled={passwordLoading}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Confirmar Nova Senha</label>
                <input
                  type="password"
                  className="input-field"
                  placeholder="Confirme a senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  disabled={passwordLoading}
                />
              </div>

              {passwordError && (
                <div style={{
                  color: 'var(--danger)',
                  fontSize: '0.8rem',
                  backgroundColor: 'var(--danger-light)',
                  padding: '10px 12px',
                  borderRadius: 'var(--border-radius-md)',
                  border: 'none',
                  fontWeight: '500'
                }}>
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div style={{
                  color: 'var(--success)',
                  fontSize: '0.8rem',
                  backgroundColor: 'var(--success-light)',
                  padding: '10px 12px',
                  borderRadius: 'var(--border-radius-md)',
                  border: 'none',
                  fontWeight: '500'
                }}>
                  {passwordSuccess}
                </div>
              )}

              <div className="grid-2" style={{ marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setNewPassword('');
                    setConfirmPassword('');
                    setPasswordError(null);
                    setPasswordSuccess(null);
                  }}
                  disabled={passwordLoading}
                  style={{ minHeight: '44px', padding: 0 }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={passwordLoading}
                  style={{ minHeight: '44px', padding: 0 }}
                >
                  {passwordLoading ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
    {avisoAberto && (
      <AvisoAdm
        key={avisoAberto.id}
        mensagem={avisoAberto}
        restantes={avisosParaAbrir.length - 1}
        onLida={() => caixa.marcarLida(avisoAberto.id)}
        onResponder={() => responderAviso(avisoAberto.id)}
        onAdiar={() => setAvisosAdiados((ids) => [...ids, avisoAberto.id])}
      />
    )}
    <nav className="bottom-nav" aria-label="Seções">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${activeSubTab === item.id ? ' nav-item-active' : ''}`}
            aria-current={activeSubTab === item.id ? 'page' : undefined}
            onClick={() => openSubTab(item.id)}
          >
            <span className="nav-icon">
              {item.icon}
              {item.count > 0 && <span className="nav-count">{item.count}</span>}
            </span>
            {item.label}
          </button>
        ))}
    </nav>
    </>
  );
};
