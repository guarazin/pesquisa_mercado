import React, { useState, useEffect } from 'react';
import { keepPreviousData, QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth, type UserRole } from '../context/AuthContext';
import { supabase, SELLER_CHANNELS, canaisDoPerfil, juntarCanais, mesmoCanal, normalizeCarteira, perfilTemCanal, uniqueCarteiras } from '../services/supabase';
import { fetchPanelClientes, fetchPanelFamilias, fetchPanelMarcas, fetchPanelPesquisas, fetchPanelProdutos, fetchPanelUsers, fetchPanelZonas } from '../services/adminQueries';
import { findClienteRepetido, findGerenteRepetido, findProdutoRepetido, findUsuarioRepetido, isDuplicateKey } from '../services/duplicates';
import { toast } from 'sonner';
import { CarteiraPicker } from '../components/CarteiraPicker';
import { SkeletonList } from '../components/SkeletonList';
import { ThemeToggle } from '../components/ThemeToggle';
import { AccountMenu } from '../components/AccountMenu';
import { DownloadApkButton } from '../components/DownloadApkButton';
import { Configuracoes } from '../components/Configuracoes';
import { DiaVisitaCampo } from '../components/DiaVisitaCampo';
import { Mensagens } from '../components/Mensagens';
import { normalizarDiaVisita } from '../services/agenda';
import { useMensagens } from '../services/mensagens';
import { useOverlayBack, withViewTransition } from '../services/nativeUi';
import { readScreen, writeScreen } from '../services/screenMemory';
import { 
  Users, Building, FolderKanban, Tag, ShoppingBag, 
  Plus, LogOut, Search, RefreshCw, FileSpreadsheet, Edit2, Trash2,
  MapPin, ChevronLeft, ChevronRight, ChevronDown, X, KeyRound, ClipboardList, SlidersHorizontal,
  Mail, Settings
} from 'lucide-react';

type TabType = 'pesquisas' | 'usuarios' | 'clientes' | 'familias' | 'marcas' | 'produtos' | 'mensagens' | 'configuracoes';

const ADMIN_TABS: TabType[] = ['pesquisas', 'usuarios', 'clientes', 'familias', 'marcas', 'produtos', 'mensagens', 'configuracoes'];

type AdminDraft = {
  activeTab?: TabType;
  searchQuery?: string;
  clientSearch?: string;
  userNome?: string;
  userUsername?: string;
  userRegra?: UserRole;
  userCanal?: string;
  userGerenteId?: string;
  userCarteiras?: string[];
  cliCodigo?: string;
  cliNome?: string;
  cliCanal?: string;
  cliSubcanal?: string;
  cliZona?: string;
  cliDia?: string;
  editDia?: string;
  clientEditDia?: string;
  cliAtivo?: boolean;
  famNome?: string;
  marcaNome?: string;
  marcaConcorrente?: boolean;
  prodNome?: string;
  prodFamiliaId?: string;
  prodMarcaId?: string;
  prodAtivo?: boolean;
  editingItem?: { type: TabType; data: any } | null;
  editName?: string;
  editField2?: string;
  editField3?: string;
  editField4?: string;
  editField5?: string;
  editCheck?: boolean;
  editUserCanal?: string;
  editUserCarteiras?: string[];
  editUserGerenteId?: string;
  selectedClientDetails?: any | null;
  clientSubTab?: 'cadastro' | 'historico' | 'precos';
  clientEditNome?: string;
  clientEditCodigo?: string;
  clientEditCanal?: string;
  clientEditSubcanal?: string;
  clientEditZona?: string;
  clientEditAtivo?: boolean;
  currentPagePesquisas?: number;
  filterStartDate?: string;
  filterEndDate?: string;
  filterVendedor?: string;
  filterCliente?: string;
  filterCanal?: string;
  filterSubcanal?: string;
  filterFamilia?: string;
  filterMarca?: string;
  filterProduto?: string;
  selectedSurvey?: any | null;
};

function asText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function CanaisDoGerente({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const selected = canaisDoPerfil(value);
  const marcado = (canal: string) => selected.some((item) => mesmoCanal(item, canal));
  const toggle = (canal: string) => {
    const next = marcado(canal) ? selected.filter((item) => !mesmoCanal(item, canal)) : [...selected, canal];
    onChange(juntarCanais(next));
  };
  return (
    <div className="canal-checks">
      {SELLER_CHANNELS.map((canal) => (
        <label key={canal} className={`carteira-option${marcado(canal) ? ' is-selected' : ''}`}>
          <input type="checkbox" checked={marcado(canal)} onChange={() => toggle(canal)} />
          <span>{canal}</span>
        </label>
      ))}
    </div>
  );
}

function gerentesDoCanal(users: Array<{ id: string; nome?: string; regra: string; canal?: string | null }>, canal: string, ignoreId?: string) {
  return users.filter((user) => user.regra === 'Gerente' && user.id !== ignoreId && perfilTemCanal(user.canal, canal));
}

function asTab(value: unknown): TabType {
  return typeof value === 'string' && ADMIN_TABS.includes(value as TabType) ? value as TabType : 'pesquisas';
}

const adminQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const AdminDashboardScreen: React.FC = () => {
  const { profile, signOut } = useAuth();
  const queryClient = useQueryClient();
  const caixa = useMensagens(profile?.id);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft] = useState(() => readScreen<AdminDraft>('admin') ?? {});
  const [activeTab, setActiveTab] = useState<TabType>(asTab(draft.activeTab));
  const [loading, setLoading] = useState(false);

  // Search filters
  const [searchQuery, setSearchQuery] = useState(asText(draft.searchQuery));
  const [clientSearch, setClientSearch] = useState(asText(draft.clientSearch));

  // --- FORM STATES ---
  // User Form
  const [userNome, setUserNome] = useState(asText(draft.userNome));
  const [userUsername, setUserUsername] = useState(asText(draft.userUsername));
  const [userPassword, setUserPassword] = useState('');
  const [userRegra, setUserRegra] = useState<UserRole>(
    draft.userRegra === 'Administrador' || draft.userRegra === 'Gerente' || draft.userRegra === 'Vendedor'
      ? draft.userRegra
      : 'Vendedor'
  );
  const [userCanal, setUserCanal] = useState(asText(draft.userCanal));
  const [userGerenteId, setUserGerenteId] = useState(asText(draft.userGerenteId));

  // Cliente Form
  const [cliCodigo, setCliCodigo] = useState(asText(draft.cliCodigo));
  const [cliNome, setCliNome] = useState(asText(draft.cliNome));
  const [cliCanal, setCliCanal] = useState(asText(draft.cliCanal));
  const [cliSubcanal, setCliSubcanal] = useState(asText(draft.cliSubcanal));
  const [cliZona, setCliZona] = useState(asText(draft.cliZona));
  const [cliDia, setCliDia] = useState(asText(draft.cliDia));
  const [cliAtivo, setCliAtivo] = useState(draft.cliAtivo !== false);
  const [importingExcel, setImportingExcel] = useState(false);

  // Família Form
  const [famNome, setFamNome] = useState(asText(draft.famNome));

  // Marca Form
  const [marcaNome, setMarcaNome] = useState(asText(draft.marcaNome));
  const [marcaConcorrente, setMarcaConcorrente] = useState(Boolean(draft.marcaConcorrente));

  // Produto Form
  const [prodNome, setProdNome] = useState(asText(draft.prodNome));
  const [prodFamiliaId, setProdFamiliaId] = useState(asText(draft.prodFamiliaId));
  const [prodMarcaId, setProdMarcaId] = useState(asText(draft.prodMarcaId));
  const [prodAtivo, setProdAtivo] = useState(draft.prodAtivo !== false);

  // Generic Edit states
  const [editingItem, setEditingItem] = useState<{ type: TabType, data: any } | null>(
    draft.editingItem && ADMIN_TABS.includes(draft.editingItem.type) && draft.editingItem.data
      ? draft.editingItem
      : null
  );
  const [editName, setEditName] = useState(asText(draft.editName));
  const [editField2, setEditField2] = useState(asText(draft.editField2));
  const [editField3, setEditField3] = useState(asText(draft.editField3));
  const [editField4, setEditField4] = useState(asText(draft.editField4));
  const [editField5, setEditField5] = useState(asText(draft.editField5));
  const [editDia, setEditDia] = useState(asText(draft.editDia));
  const [editCheck, setEditCheck] = useState(Boolean(draft.editCheck));
  const [editUserCanal, setEditUserCanal] = useState(asText(draft.editUserCanal));
  const [userCarteiras, setUserCarteiras] = useState<string[]>(
    Array.isArray(draft.userCarteiras) ? draft.userCarteiras.filter((item) => typeof item === 'string') : []
  );
  const [editUserCarteiras, setEditUserCarteiras] = useState<string[]>(
    Array.isArray(draft.editUserCarteiras) ? draft.editUserCarteiras.filter((item) => typeof item === 'string') : []
  );
  const [editUserGerenteId, setEditUserGerenteId] = useState(asText(draft.editUserGerenteId));

  // --- MODULO 2: NEW STATES ---
  // Client Details CRM Modal states
  const [selectedClientDetails, setSelectedClientDetails] = useState<any | null>(
    draft.selectedClientDetails && typeof draft.selectedClientDetails === 'object' && draft.selectedClientDetails.id
      ? draft.selectedClientDetails
      : null
  );
  const [clientSubTab, setClientSubTab] = useState<'cadastro' | 'historico' | 'precos'>(
    draft.clientSubTab === 'historico' || draft.clientSubTab === 'precos' ? draft.clientSubTab : 'cadastro'
  );
  const [clientHistory, setClientHistory] = useState<any[]>([]);
  const [loadingClientHistory, setLoadingClientHistory] = useState(false);
  const [selectedClientProductId, setSelectedClientProductId] = useState('');

  // Modulo 2: Client Edit Details
  const [clientEditNome, setClientEditNome] = useState(asText(draft.clientEditNome));
  const [clientEditCodigo, setClientEditCodigo] = useState(asText(draft.clientEditCodigo));
  const [clientEditCanal, setClientEditCanal] = useState(asText(draft.clientEditCanal));
  const [clientEditSubcanal, setClientEditSubcanal] = useState(asText(draft.clientEditSubcanal));
  const [clientEditZona, setClientEditZona] = useState(asText(draft.clientEditZona));
  const [clientEditDia, setClientEditDia] = useState(asText(draft.clientEditDia));
  const [clientEditAtivo, setClientEditAtivo] = useState(draft.clientEditAtivo !== false);

  // Pesquisas tab lists & pagination states
  const [currentPagePesquisas, setCurrentPagePesquisas] = useState(
    typeof draft.currentPagePesquisas === 'number' && draft.currentPagePesquisas > 0 ? draft.currentPagePesquisas : 1
  );
  const itemsPerPagePesquisas = 10;

  const defaultStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const defaultEnd = new Date().toISOString().split('T')[0];

  // Filters for Pesquisas dashboard
  const [filterStartDate, setFilterStartDate] = useState(asText(draft.filterStartDate, defaultStart));
  const [filterEndDate, setFilterEndDate] = useState(asText(draft.filterEndDate, defaultEnd));
  const [filterVendedor, setFilterVendedor] = useState(asText(draft.filterVendedor));
  const [filterCliente, setFilterCliente] = useState(asText(draft.filterCliente));
  const [filterCanal, setFilterCanal] = useState(asText(draft.filterCanal));
  const [filterSubcanal, setFilterSubcanal] = useState(asText(draft.filterSubcanal));
  const [filterFamilia, setFilterFamilia] = useState(asText(draft.filterFamilia));
  const [filterMarca, setFilterMarca] = useState(asText(draft.filterMarca));
  const [filterProduto, setFilterProduto] = useState(asText(draft.filterProduto));

  // Selected Survey for Drill-Down details view modal
  const [selectedSurvey, setSelectedSurvey] = useState<any | null>(
    draft.selectedSurvey && typeof draft.selectedSurvey === 'object' && draft.selectedSurvey.id
      ? draft.selectedSurvey
      : null
  );

  // Password Modal State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    writeScreen('admin', {
      activeTab,
      searchQuery,
      clientSearch,
      userNome,
      userUsername,
      userRegra,
      userCanal,
      userGerenteId,
      userCarteiras,
      cliCodigo,
      cliNome,
      cliCanal,
      cliSubcanal,
      cliZona,
      cliDia,
      editDia,
      clientEditDia,
      cliAtivo,
      famNome,
      marcaNome,
      marcaConcorrente,
      prodNome,
      prodFamiliaId,
      prodMarcaId,
      prodAtivo,
      editingItem,
      editName,
      editField2,
      editField3,
      editField4,
      editField5,
      editCheck,
      editUserCanal,
      editUserCarteiras,
      editUserGerenteId,
      selectedClientDetails,
      clientSubTab,
      clientEditNome,
      clientEditCodigo,
      clientEditCanal,
      clientEditSubcanal,
      clientEditZona,
      clientEditAtivo,
      currentPagePesquisas,
      filterStartDate,
      filterEndDate,
      filterVendedor,
      filterCliente,
      filterCanal,
      filterSubcanal,
      filterFamilia,
      filterMarca,
      filterProduto,
      selectedSurvey,
    });
  }, [
    activeTab, searchQuery, clientSearch, userNome, userUsername, userRegra, userCanal, userGerenteId, userCarteiras,
    cliCodigo, cliNome, cliCanal, cliSubcanal, cliZona, cliDia, editDia, clientEditDia, cliAtivo, famNome, marcaNome, marcaConcorrente,
    prodNome, prodFamiliaId, prodMarcaId, prodAtivo, editingItem, editName, editField2, editField3, editField4, editField5,
    editCheck, editUserCanal, editUserCarteiras, editUserGerenteId, selectedClientDetails, clientSubTab,
    clientEditNome, clientEditCodigo, clientEditCanal, clientEditSubcanal, clientEditZona, clientEditAtivo,
    currentPagePesquisas, filterStartDate, filterEndDate, filterVendedor, filterCliente, filterCanal, filterSubcanal,
    filterFamilia, filterMarca, filterProduto, selectedSurvey,
  ]);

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

  // Show Toast
  const triggerNotification = (type: 'success' | 'error', text: string) => {
    if (type === 'success') toast.success(text);
    else toast.error(text);
  };

  const openTab = (tab: TabType) => {
    if (tab === activeTab) return;
    withViewTransition(() => setActiveTab(tab));
  };

  useOverlayBack(Boolean(editingItem), () => setEditingItem(null));
  useOverlayBack(Boolean(selectedSurvey), () => setSelectedSurvey(null));
  useOverlayBack(Boolean(selectedClientDetails), () => setSelectedClientDetails(null));
  useOverlayBack(showPasswordModal, () => setShowPasswordModal(false));

  const panelScope = { regra: profile?.regra, canal: profile?.canal };
  const clienteTerm = activeTab === 'clientes' ? clientSearch : '';

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', profile?.id, profile?.regra, profile?.canal],
    queryFn: () => fetchPanelUsers(panelScope),
    enabled: Boolean(profile) && (activeTab === 'pesquisas' || activeTab === 'usuarios'),
  });
  const clientesQuery = useQuery({
    queryKey: ['admin', 'clientes', profile?.id, profile?.regra, profile?.canal, clienteTerm],
    queryFn: () => fetchPanelClientes(panelScope, clienteTerm),
    enabled: Boolean(profile) && (activeTab === 'pesquisas' || activeTab === 'clientes'),
    placeholderData: keepPreviousData,
  });
  const familiasQuery = useQuery({
    queryKey: ['admin', 'familias'],
    queryFn: fetchPanelFamilias,
    enabled: Boolean(profile) && (activeTab === 'pesquisas' || activeTab === 'familias' || activeTab === 'produtos'),
  });
  const marcasQuery = useQuery({
    queryKey: ['admin', 'marcas'],
    queryFn: fetchPanelMarcas,
    enabled: Boolean(profile) && (activeTab === 'pesquisas' || activeTab === 'marcas' || activeTab === 'produtos'),
  });
  const produtosQuery = useQuery({
    queryKey: ['admin', 'produtos'],
    queryFn: fetchPanelProdutos,
    enabled: Boolean(profile) && (activeTab === 'pesquisas' || activeTab === 'produtos'),
  });
  const zonasQuery = useQuery({
    queryKey: ['admin', 'zonas'],
    queryFn: fetchPanelZonas,
    enabled: Boolean(profile) && (activeTab === 'usuarios' || activeTab === 'clientes'),
  });
  const pesquisasQuery = useQuery({
    queryKey: ['admin', 'pesquisas', profile?.id, profile?.regra, profile?.canal, filterStartDate, filterEndDate],
    queryFn: () => fetchPanelPesquisas(panelScope, filterStartDate, filterEndDate),
    enabled: Boolean(profile) && activeTab === 'pesquisas',
  });

  const usersList = usersQuery.data ?? [];
  const clientesList = clientesQuery.data ?? [];
  const familiasList = familiasQuery.data ?? [];
  const marcasList = marcasQuery.data ?? [];
  const produtosList = produtosQuery.data ?? [];
  const zonaOptions = zonasQuery.data ?? [];
  const pesquisasList = pesquisasQuery.data ?? [];
  const loadingPesquisas = pesquisasQuery.isFetching;

  const loadUsers = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }); };
  const loadClientes = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'clientes'] }); };
  const loadFamilias = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'familias'] }); };
  const loadMarcas = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'marcas'] }); };
  const loadProdutos = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'produtos'] }); };
  const loadZonas = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'zonas'] }); };
  const loadPesquisas = () => { void queryClient.invalidateQueries({ queryKey: ['admin', 'pesquisas'] }); };

  // Load research history for a specific client (Module 2)
  const loadClientHistory = async (clientId: string) => {
    setLoadingClientHistory(true);
    try {
      const { data, error } = await supabase
        .from('pesquisas')
        .select(`
          id, data_hora, latitude, longitude, gps_precisao,
          perfis:usuario_id (nome),
          pesquisa_itens (
            id, produto_id, estoque, unidade_medida, preco_unidade, preco_caixa_varejo, preco_caixa_atacado, observacao,
            produtos (id, nome, familia_id, familias:familia_id(nome), marca_id, marcas:marca_id(nome))
          )
        `)
        .eq('cliente_id', clientId)
        .order('data_hora', { ascending: false });

      if (error) throw error;
      setClientHistory(data || []);
      
      // Auto-select first product ID if items exist
      if (data && data.length > 0) {
        const firstProdId = data[0].pesquisa_itens?.[0]?.produto_id || '';
        setSelectedClientProductId(firstProdId);
      } else {
        setSelectedClientProductId('');
      }
    } catch (err: any) {
      console.error('Error loading client history:', err);
      triggerNotification('error', `Erro ao carregar histórico: ${err.message || err}`);
    } finally {
      setLoadingClientHistory(false);
    }
  };

  useEffect(() => {
    const clientId = draft.selectedClientDetails?.id;
    if (typeof clientId === 'string' && clientId) loadClientHistory(clientId);
  }, [draft.selectedClientDetails?.id]);

  const handleOpenClientDetails = (client: any) => {
    setSelectedClientDetails(client);
    setClientSubTab('cadastro');
    setClientEditNome(client.nome_cliente || '');
    setClientEditCodigo(client.codigo_cliente || '');
    setClientEditCanal(client.canal || '');
    setClientEditSubcanal(client.subcanal || '');
    setClientEditZona(client.zona || '');
    setClientEditDia(client.dia_visita || '');
    setClientEditAtivo(client.ativo ?? true);
    loadClientHistory(client.id);
  };

  const handleUpdateClientDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientDetails) return;
    setLoading(true);
    try {
      const now = new Date().toISOString();
      const updatedUser = profile?.nome || 'Sistema';
      const codigo = clientEditCodigo.trim().toUpperCase();
      const canal = clientEditCanal.trim();
      const repetido = await findClienteRepetido(codigo, canal, selectedClientDetails.id);
      if (repetido) {
        throw new Error(`Já existe o cliente "${repetido.nome_cliente}" com o código ${codigo} no canal ${canal}.`);
      }
      const { error } = await supabase
        .from('clientes')
        .update({
          nome_cliente: clientEditNome.trim(),
          codigo_cliente: codigo,
          canal,
          subcanal: clientEditSubcanal.trim(),
          zona: normalizeCarteira(clientEditZona),
          dia_visita: normalizarDiaVisita(clientEditDia) || null,
          ativo: clientEditAtivo,
          editado_por: updatedUser,
          editado_em: now
        })
        .eq('id', selectedClientDetails.id);

      if (error) throw error;
      
      triggerNotification('success', 'Cadastro do cliente atualizado com sucesso!');
      
      const updatedClient = {
        ...selectedClientDetails,
        nome_cliente: clientEditNome.trim(),
        codigo_cliente: clientEditCodigo.trim().toUpperCase(),
        canal: clientEditCanal.trim(),
        subcanal: clientEditSubcanal.trim(),
        zona: normalizeCarteira(clientEditZona),
        dia_visita: normalizarDiaVisita(clientEditDia) || null,
        ativo: clientEditAtivo,
        editado_por: updatedUser,
        editado_em: now
      };
      setSelectedClientDetails(updatedClient);
      
      loadClientes();
      loadZonas();
    } catch (err: any) {
      console.error(err);
      triggerNotification('error', `Erro ao atualizar cliente: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Set wide-layout class on mount for Admin/Gerente view
  useEffect(() => {
    const rootEl = document.getElementById('root');
    if (rootEl) {
      rootEl.classList.add('wide-layout');
    }
    return () => {
      if (rootEl) {
        rootEl.classList.remove('wide-layout');
      }
    };
  }, []);

  useEffect(() => {
    setSearchQuery('');
    setClientSearch('');
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'clientes') return;
    const timer = window.setTimeout(() => setClientSearch(searchQuery.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [searchQuery, activeTab]);

  useEffect(() => {
    if (userRegra !== 'Vendedor' || !userCanal) return;
    const matches = gerentesDoCanal(usersQuery.data ?? [], userCanal);
    if (matches.length === 1) setUserGerenteId(matches[0].id);
    else if (!matches.some((item) => item.id === userGerenteId)) setUserGerenteId('');
  }, [userRegra, userCanal, usersQuery.data, userGerenteId]);

  useEffect(() => {
    if (editField2 !== 'Vendedor' || !editUserCanal || editingItem?.type !== 'usuarios') return;
    const matches = gerentesDoCanal(usersQuery.data ?? [], editUserCanal, editingItem.data.id);
    if (matches.length === 1) setEditUserGerenteId(matches[0].id);
    else if (!matches.some((item) => item.id === editUserGerenteId)) setEditUserGerenteId('');
  }, [editField2, editUserCanal, usersQuery.data, editUserGerenteId, editingItem]);

  useEffect(() => {
    if (!pesquisasQuery.error) return;
    const message = pesquisasQuery.error instanceof Error ? pesquisasQuery.error.message : 'falha ao consultar';
    toast.error(`Erro ao carregar pesquisas: ${message}`);
  }, [pesquisasQuery.error]);

  // --- SUBMIT HANDLERS ---
  // Create User (Sign Up in Supabase Auth & insertion in Public Profiles)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userNome.trim() || !userUsername.trim() || !userPassword) {
      triggerNotification('error', 'Preencha todos os campos do usuário.');
      return;
    }
    if (userPassword.length < 6) {
      triggerNotification('error', 'A senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (userRegra === 'Vendedor' && !userCanal.trim()) {
      triggerNotification('error', 'Selecione o canal.');
      return;
    }
    if (userRegra === 'Gerente' && canaisDoPerfil(userCanal).length === 0) {
      triggerNotification('error', 'Selecione pelo menos um canal.');
      return;
    }

    try {
      setLoading(true);

      const targetUsername = userUsername.trim().toLowerCase();
      const repetido = await findUsuarioRepetido(targetUsername);
      if (repetido) {
        const quem = repetido.regra === 'Vendedor' ? 'vendedor' : repetido.regra === 'Gerente' ? 'gerente' : repetido.regra === 'Administrador' ? 'administrador' : 'usuário';
        throw new Error(`Já existe um ${quem} com o login @${targetUsername}.`);
      }
      if (userRegra === 'Gerente') {
        const gerenteRepetido = await findGerenteRepetido(targetUsername, userNome);
        if (gerenteRepetido) {
          throw new Error(`Já existe o gerente "${gerenteRepetido.nome}" com o código @${targetUsername}.`);
        }
      }
      const { error } = await supabase.rpc('criar_usuario', {
        p_username: targetUsername,
        p_password: userPassword,
        p_nome: userNome.trim(),
        p_regra: userRegra,
        p_canal: userRegra === 'Vendedor' || userRegra === 'Gerente' ? (userCanal.trim() || null) : null,
        p_gerente_id: userRegra === 'Vendedor' ? (userGerenteId || null) : null
      });

      if (error) {
        throw error;
      }

      if (userRegra === 'Vendedor') {
        const { data: created, error: createdError } = await supabase
          .from('perfis')
          .select('id')
          .eq('username', targetUsername)
          .single();
        if (createdError) throw createdError;
        const { error: carteiraError } = await supabase.rpc('definir_carteiras', {
          p_user_id: created.id,
          p_carteiras: uniqueCarteiras(userCarteiras)
        });
        if (carteiraError) throw carteiraError;
      }

      triggerNotification('success', `Usuário "${userNome}" criado com sucesso!`);
      // Reset form
      setUserNome('');
      setUserUsername('');
      setUserPassword('');
      setUserRegra('Vendedor');
      setUserCanal('');
      setUserGerenteId('');
      setUserCarteiras([]);
      loadUsers();
    } catch (err: any) {
      const message = isDuplicateKey(err)
        ? `Já existe um usuário com o login @${userUsername.trim().toLowerCase()}.`
        : (err.message || err);
      triggerNotification('error', `Erro ao criar usuário: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  // Create Cliente
  const handleCreateCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cliCodigo.trim() || !cliNome.trim() || !cliCanal.trim() || !cliSubcanal.trim() || !cliZona.trim()) {
      triggerNotification('error', 'Preencha código, nome, canal, subcanal e zona.');
      return;
    }

    try {
      setLoading(true);
      const codigo = cliCodigo.trim().toUpperCase();
      const canal = cliCanal.trim();
      const repetido = await findClienteRepetido(codigo, canal);
      if (repetido) {
        throw new Error(`Já existe o cliente "${repetido.nome_cliente}" com o código ${codigo} no canal ${canal}.`);
      }
      const { error } = await supabase.from('clientes').insert({
        codigo_cliente: codigo,
        nome_cliente: cliNome.trim(),
        canal,
        subcanal: cliSubcanal.trim(),
        zona: normalizeCarteira(cliZona),
        dia_visita: normalizarDiaVisita(cliDia) || null,
        ativo: cliAtivo,
        criado_por: profile?.nome || 'Sistema'
      });

      if (error) throw error;

      triggerNotification('success', 'Cliente cadastrado com sucesso!');
      setCliCodigo('');
      setCliNome('');
      setCliCanal('');
      setCliSubcanal('');
      setCliZona('');
      setCliDia('');
      setCliAtivo(true);
      loadClientes();
      loadZonas();
    } catch (err: any) {
      const message = isDuplicateKey(err)
        ? `Já existe um cliente com o código ${cliCodigo.trim().toUpperCase()} no canal ${cliCanal.trim()}.`
        : (err.message || err);
      triggerNotification('error', `Erro ao salvar cliente: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  // Import Clientes via Excel/CSV
  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    const file = files[0];
    setImportingExcel(true);
    setLoading(true);

    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const ab = evt.target?.result;
          if (!ab) throw new Error('Falha ao ler o arquivo.');

          const XLSX = await import('xlsx');
          const wb = XLSX.read(ab, { type: 'array' });
          const sheetName = wb.SheetNames[0];
          const ws = wb.Sheets[sheetName];
          // header: 1 reads sheet as a 2D array, raw: false preserves formatting (like leading zeros)
          const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) as any[][];
          
          if (rows.length <= 1) {
            triggerNotification('error', 'A planilha está vazia.');
            setImportingExcel(false);
            setLoading(false);
            return;
          }

          const cleanHeader = (rows[0] || []).map((cell) =>
            String(cell || '')
              .trim()
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/\s+/g, '')
          );
          const columnIndex = (...names: string[]) => cleanHeader.findIndex((cell) => names.includes(cell));
          const headerCodigo = columnIndex('codigo', 'codigocliente');
          const headerNome = columnIndex('nome', 'nomecliente', 'clientenome');
          const headerCanal = columnIndex('canal');
          const headerSubcanal = columnIndex('subcanal');
          const headerZona = columnIndex('zona', 'carteira');
          const headerDia = columnIndex('diadevisita', 'diavisita', 'diadavisita', 'dia');
          const hasHeader = headerCodigo >= 0 && headerNome >= 0 && headerZona >= 0;
          const codigoIdx = hasHeader ? headerCodigo : 0;
          const nomeIdx = hasHeader ? headerNome : 1;
          const canalIdx = hasHeader ? headerCanal : 2;
          const subcanalIdx = hasHeader ? headerSubcanal : 3;
          const zonaIdx = hasHeader ? headerZona : 4;
          const startRow = hasHeader ? 1 : 0;

          const batchData: any[] = [];
          let skipped = 0;
          let diasInvalidos = 0;
          for (let i = startRow; i < rows.length; i++) {
            const row = rows[i];
            if (!row || row.length === 0) continue;

            const readCell = (index: number) => (index >= 0 && row[index] !== undefined ? String(row[index]).trim() : '');
            const codigo = readCell(codigoIdx).toUpperCase();
            const nome_cliente = readCell(nomeIdx);
            const zona = normalizeCarteira(readCell(zonaIdx));

            if (!codigo || !nome_cliente || !zona) {
              skipped += 1;
              continue;
            }

            const diaPlanilha = hasHeader ? readCell(headerDia) : '';
            const dia_visita = normalizarDiaVisita(diaPlanilha);
            if (diaPlanilha && !dia_visita) diasInvalidos += 1;

            batchData.push({
              codigo_cliente: codigo,
              nome_cliente,
              canal: readCell(canalIdx) || 'Varejo',
              subcanal: readCell(subcanalIdx) || 'Outros',
              zona,
              ativo: true,
              ...(dia_visita ? { dia_visita } : {})
            });
          }

          if (batchData.length === 0) {
            triggerNotification('error', 'Nenhum cliente válido encontrado. Use as colunas Código, Nome, Canal, Subcanal e Zona.');
            setImportingExcel(false);
            setLoading(false);
            return;
          }

          // Deduplicate the batchData in frontend to prevent database conflict crashes
          const uniqueBatchMap = new Map<string, any>();
          for (const item of batchData) {
            const key = `${item.codigo_cliente}::${item.canal}`;
            uniqueBatchMap.set(key, item);
          }
          const finalBatch = Array.from(uniqueBatchMap.values());

          // Linhas sem dia de visita vão à parte: assim o dia já salvo no cliente não é apagado.
          const comDia = finalBatch.filter((item) => item.dia_visita);
          const semDia = finalBatch.filter((item) => !item.dia_visita);
          for (const grupo of [comDia, semDia]) {
            if (grupo.length === 0) continue;
            const { error } = await supabase
              .from('clientes')
              .upsert(grupo, { onConflict: 'codigo_cliente,canal' });
            if (error) throw error;
          }

          const skippedNote = skipped > 0 ? ` ${skipped} linhas foram ignoradas por falta de código, nome ou zona.` : '';
          const diaNote = ` ${comDia.length} com dia de visita.`;
          triggerNotification('success', `Importação concluída! ${finalBatch.length} clientes adicionados/atualizados.${diaNote}${skippedNote}`);
          if (diasInvalidos > 0) {
            toast.warning(`${diasInvalidos} clientes com dia de visita não reconhecido. Use o formato SEG1 ou SEG2.`, { duration: 10000 });
          }
          loadClientes();
          loadZonas();
        } catch (err: any) {
          console.error(err);
          triggerNotification('error', `Erro ao processar planilha: ${err.message || err}`);
        } finally {
          setImportingExcel(false);
          setLoading(false);
          e.target.value = '';
        }
      };
      
      reader.readAsArrayBuffer(file);
    } catch (err: any) {
      console.error(err);
      triggerNotification('error', `Erro na leitura do arquivo: ${err.message || err}`);
      setImportingExcel(false);
      setLoading(false);
      e.target.value = '';
    }
  };

  // Helper to open edit modal and bind initial values
  const startEditing = (type: TabType, item: any) => {
    setEditingItem({ type, data: item });
    if (type === 'usuarios') {
      setEditName(item.nome);
      setEditField2(item.regra);
      setEditField3(''); // password remains blank
      setEditUserCanal(item.canal || '');
      setEditUserGerenteId(item.gerente_id || '');
      setEditUserCarteiras(Array.isArray(item.carteiras) ? item.carteiras : []);
    } else if (type === 'clientes') {
      setEditName(item.nome_cliente);
      setEditField2(item.codigo_cliente);
      setEditField3(item.canal);
      setEditField4(item.subcanal);
      setEditField5(item.zona || '');
      setEditDia(item.dia_visita || '');
      setEditCheck(item.ativo);
    } else if (type === 'familias') {
      setEditName(item.nome);
    } else if (type === 'marcas') {
      setEditName(item.nome);
      setEditCheck(item.eh_concorrente);
    } else if (type === 'produtos') {
      setEditName(item.nome);
      setEditField2(item.familia_id);
      setEditField3(item.marca_id);
      setEditCheck(item.ativo);
    }
  };

  // Handler to execute update queries
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setLoading(true);

    try {
      if (editingItem.type === 'usuarios') {
        if (editField2 === 'Vendedor' && !editUserCanal.trim()) {
          triggerNotification('error', 'Selecione o canal.');
          setLoading(false);
          return;
        }
        if (editField2 === 'Gerente' && canaisDoPerfil(editUserCanal).length === 0) {
          triggerNotification('error', 'Selecione pelo menos um canal.');
          setLoading(false);
          return;
        }
        if (editField2 === 'Gerente') {
          const gerenteRepetido = await findGerenteRepetido(editingItem.data.username, editName, editingItem.data.id);
          if (gerenteRepetido) {
            throw new Error(`Já existe o gerente "${gerenteRepetido.nome}" com o código @${editingItem.data.username}.`);
          }
        }
        const { error } = await supabase.rpc('editar_usuario', {
          p_user_id: editingItem.data.id,
          p_nome: editName.trim(),
          p_regra: editField2,
          p_password: editField3 || null,
          p_canal: editField2 === 'Vendedor' || editField2 === 'Gerente' ? (editUserCanal.trim() || null) : null,
          p_gerente_id: editField2 === 'Vendedor' ? (editUserGerenteId || null) : null
        });
        if (error) throw error;

        const { error: carteiraError } = await supabase.rpc('definir_carteiras', {
          p_user_id: editingItem.data.id,
          p_carteiras: editField2 === 'Vendedor' ? uniqueCarteiras(editUserCarteiras) : []
        });
        if (carteiraError) throw carteiraError;

        triggerNotification('success', 'Usuário atualizado com sucesso!');
        loadUsers();
      } 
      else if (editingItem.type === 'clientes') {
        const codigo = editField2.trim().toUpperCase();
        const canal = editField3.trim();
        const repetido = await findClienteRepetido(codigo, canal, editingItem.data.id);
        if (repetido) {
          throw new Error(`Já existe o cliente "${repetido.nome_cliente}" com o código ${codigo} no canal ${canal}.`);
        }
        const { error } = await supabase
          .from('clientes')
          .update({
            nome_cliente: editName.trim(),
            codigo_cliente: codigo,
            canal,
            subcanal: editField4.trim(),
            zona: normalizeCarteira(editField5 || ''),
            dia_visita: normalizarDiaVisita(editDia) || null,
            ativo: editCheck,
            editado_por: profile?.nome || 'Sistema',
            editado_em: new Date().toISOString()
          })
          .eq('id', editingItem.data.id);
        if (error) throw error;
        triggerNotification('success', 'Cliente atualizado com sucesso!');
        loadClientes();
      }
      else if (editingItem.type === 'familias') {
        const { error } = await supabase
          .from('familias')
          .update({ 
            nome: editName.trim(),
            editado_por: profile?.nome || 'Sistema',
            editado_em: new Date().toISOString()
          })
          .eq('id', editingItem.data.id);
        if (error) throw error;
        triggerNotification('success', 'Família atualizada com sucesso!');
        loadFamilias();
      }
      else if (editingItem.type === 'marcas') {
        const { error } = await supabase
          .from('marcas')
          .update({
            nome: editName.trim(),
            eh_concorrente: editCheck,
            editado_por: profile?.nome || 'Sistema',
            editado_em: new Date().toISOString()
          })
          .eq('id', editingItem.data.id);
        if (error) throw error;
        triggerNotification('success', 'Marca atualizada com sucesso!');
        loadMarcas();
      }
      else if (editingItem.type === 'produtos') {
        const repetido = await findProdutoRepetido(editName, editField2, editField3, editingItem.data.id);
        if (repetido) {
          throw new Error(`Já existe um produto chamado "${editName.trim()}" nessa família e marca.`);
        }
        const { error } = await supabase
          .from('produtos')
          .update({
            nome: editName.trim(),
            familia_id: editField2,
            marca_id: editField3,
            ativo: editCheck,
            editado_por: profile?.nome || 'Sistema',
            editado_em: new Date().toISOString()
          })
          .eq('id', editingItem.data.id);
        if (error) throw error;
        triggerNotification('success', 'Produto atualizado com sucesso!');
        loadProdutos();
      }

      setEditingItem(null);
    } catch (err: any) {
      console.error(err);
      const message = isDuplicateKey(err) ? 'Esse cadastro já existe.' : (err.message || err);
      triggerNotification('error', `Erro ao atualizar: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  // Delete registration item
  const handleDeleteItem = async (type: TabType, id: string, name: string) => {
    if (!window.confirm(`Tem certeza de que deseja excluir "${name}"?`)) return;
    
    setLoading(true);
    try {
      if (type === 'usuarios') {
        const { error } = await supabase.rpc('deletar_usuario', { p_user_id: id });
        if (error) throw error;
        triggerNotification('success', 'Usuário excluído com sucesso!');
        loadUsers();
      } else if (type === 'clientes') {
        const { error } = await supabase.from('clientes').delete().eq('id', id);
        if (error) {
          if (error.code === '23503') {
            throw new Error('Não é possível excluir este cliente pois ele já possui pesquisas vinculadas.');
          }
          throw error;
        }
        triggerNotification('success', 'Cliente excluído com sucesso!');
        loadClientes();
      } else if (type === 'familias') {
        const { error } = await supabase.from('familias').delete().eq('id', id);
        if (error) {
          if (error.code === '23503') {
            throw new Error('Não é possível excluir esta família pois ela possui produtos vinculados.');
          }
          throw error;
        }
        triggerNotification('success', 'Família excluída com sucesso!');
        loadFamilias();
      } else if (type === 'marcas') {
        const { error } = await supabase.from('marcas').delete().eq('id', id);
        if (error) {
          if (error.code === '23503') {
            throw new Error('Não é possível excluir esta marca pois ela possui produtos vinculados.');
          }
          throw error;
        }
        triggerNotification('success', 'Marca excluída com sucesso!');
        loadMarcas();
      } else if (type === 'produtos') {
        const { error } = await supabase.from('produtos').delete().eq('id', id);
        if (error) {
          if (error.code === '23503') {
            throw new Error('Não é possível excluir este produto pois ele já foi utilizado em pesquisas.');
          }
          throw error;
        }
        triggerNotification('success', 'Produto excluído com sucesso!');
        loadProdutos();
      }
    } catch (err: any) {
      console.error(err);
      triggerNotification('error', `Erro ao excluir: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Create Família
  const handleCreateFamilia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!famNome.trim()) {
      triggerNotification('error', 'Preencha o nome da família.');
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase.from('familias').insert({
        nome: famNome.trim(),
        criado_por: profile?.nome || 'Sistema'
      });

      if (error) throw error;

      triggerNotification('success', 'Família cadastrada com sucesso!');
      setFamNome('');
      loadFamilias();
    } catch (err: any) {
      triggerNotification('error', `Erro ao salvar família: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Create Marca
  const handleCreateMarca = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!marcaNome.trim()) {
      triggerNotification('error', 'Preencha o nome da marca.');
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase.from('marcas').insert({
        nome: marcaNome.trim(),
        eh_concorrente: marcaConcorrente,
        criado_por: profile?.nome || 'Sistema'
      });

      if (error) throw error;

      triggerNotification('success', 'Marca cadastrada com sucesso!');
      setMarcaNome('');
      setMarcaConcorrente(false);
      loadMarcas();
    } catch (err: any) {
      triggerNotification('error', `Erro ao salvar marca: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Create Produto
  const handleCreateProduto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodNome.trim() || !prodFamiliaId || !prodMarcaId) {
      triggerNotification('error', 'Preencha todos os campos do produto.');
      return;
    }

    try {
      setLoading(true);
      const repetido = await findProdutoRepetido(prodNome, prodFamiliaId, prodMarcaId);
      if (repetido) {
        throw new Error(`Já existe um produto chamado "${prodNome.trim()}" nessa família e marca.`);
      }
      const { error } = await supabase.from('produtos').insert({
        nome: prodNome.trim(),
        familia_id: prodFamiliaId,
        marca_id: prodMarcaId,
        ativo: prodAtivo,
        criado_por: profile?.nome || 'Sistema'
      });

      if (error) throw error;

      triggerNotification('success', 'Produto cadastrado com sucesso!');
      setProdNome('');
      setProdFamiliaId('');
      setProdMarcaId('');
      setProdAtivo(true);
      loadProdutos();
    } catch (err: any) {
      const message = isDuplicateKey(err)
        ? `Já existe um produto chamado "${prodNome.trim()}" nessa família e marca.`
        : (err.message || err);
      triggerNotification('error', `Erro ao salvar produto: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  // Filter listings
  const filteredPesquisas = pesquisasList.filter(p => {
    // 1. Date filter
    const surveyDate = p.data_hora.split('T')[0];
    if (filterStartDate && surveyDate < filterStartDate) return false;
    if (filterEndDate && surveyDate > filterEndDate) return false;

    // 2. Vendedor filter
    if (filterVendedor && p.usuario_id !== filterVendedor) return false;

    // 3. Cliente filter
    if (filterCliente) {
      const term = filterCliente.toLowerCase().trim();
      const matchName = p.clientes?.nome_cliente?.toLowerCase().includes(term);
      const matchCode = p.clientes?.codigo_cliente?.toLowerCase().includes(term);
      if (!matchName && !matchCode) return false;
    }

    // 4. Canal filter
    if (filterCanal && p.clientes?.canal !== filterCanal) return false;

    // 5. Subcanal filter
    if (filterSubcanal && p.clientes?.subcanal !== filterSubcanal) return false;

    // 6. Familia filter
    if (filterFamilia) {
      const hasFamilia = p.pesquisa_itens?.some((item: any) => item.produtos?.familia_id === filterFamilia);
      if (!hasFamilia) return false;
    }

    // 7. Marca filter
    if (filterMarca) {
      const hasMarca = p.pesquisa_itens?.some((item: any) => item.produtos?.marca_id === filterMarca);
      if (!hasMarca) return false;
    }

    // 8. Produto filter
    if (filterProduto) {
      const hasProd = p.pesquisa_itens?.some((item: any) => item.produto_id === filterProduto);
      if (!hasProd) return false;
    }

    return true;
  });

  const totalPagesPesquisas = Math.ceil(filteredPesquisas.length / itemsPerPagePesquisas);
  const paginatedPesquisas = filteredPesquisas.slice(
    (currentPagePesquisas - 1) * itemsPerPagePesquisas,
    currentPagePesquisas * itemsPerPagePesquisas
  );

  const handleClearFilters = () => {
    setFilterStartDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
    setFilterEndDate(new Date().toISOString().split('T')[0]);
    setFilterVendedor('');
    setFilterCliente('');
    setFilterCanal('');
    setFilterSubcanal('');
    setFilterFamilia('');
    setFilterMarca('');
    setFilterProduto('');
    setCurrentPagePesquisas(1);
  };

  const handleExportExcel = async () => {
    if (filteredPesquisas.length === 0) {
      toast.error('Nenhum resultado filtrado para exportar.');
      return;
    }

    const XLSX = await import('xlsx');

    // 1. Prepare Pesquisas Sheet Data (Visitas)
    const pesquisasData = filteredPesquisas.map(p => ({
      'ID Pesquisa': p.id,
      'Data': new Date(p.data_hora).toLocaleDateString('pt-BR'),
      'Hora': new Date(p.data_hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      'Vendedor': p.perfis?.nome || 'Desconhecido',
      'Código Cliente': p.clientes?.codigo_cliente || '',
      'Nome Cliente': p.clientes?.nome_cliente || '',
      'Canal': p.clientes?.canal || '',
      'Subcanal': p.clientes?.subcanal || '',
      'Zona': p.clientes?.zona || '',
      'Quantidade Itens': p.pesquisa_itens?.length || 0,
      'Latitude': p.latitude || '',
      'Longitude': p.longitude || '',
      'Precisão GPS (m)': p.gps_precisao || '',
    }));

    // 2. Prepare Itens Sheet Data (Completo: Visita + Itens)
    const itensData: any[] = [];
    filteredPesquisas.forEach(p => {
      if (p.pesquisa_itens && p.pesquisa_itens.length > 0) {
        p.pesquisa_itens.forEach((item: any) => {
          itensData.push({
            'ID Pesquisa': p.id,
            'Data': new Date(p.data_hora).toLocaleDateString('pt-BR'),
            'Hora': new Date(p.data_hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
            'Vendedor': p.perfis?.nome || '',
            'Código Cliente': p.clientes?.codigo_cliente || '',
            'Nome Cliente': p.clientes?.nome_cliente || '',
            'Canal': p.clientes?.canal || '',
            'Subcanal': p.clientes?.subcanal || '',
            'Zona': p.clientes?.zona || '',
            'Família': item.produtos?.familias?.nome || '',
            'Marca': item.produtos?.marcas?.nome || '',
            'Produto': item.produtos?.nome || '',
            'Estoque': item.estoque,
            'Medida': item.unidade_medida,
            'Preço Unidade (R$)': item.preco_unidade !== null && item.preco_unidade !== undefined ? item.preco_unidade : '',
            'Preço Caixa Varejo (R$)': item.preco_caixa_varejo !== null && item.preco_caixa_varejo !== undefined ? item.preco_caixa_varejo : '',
            'Preço Caixa Atacado (R$)': item.preco_caixa_atacado !== null && item.preco_caixa_atacado !== undefined ? item.preco_caixa_atacado : '',
            'Observação': item.observacao || '',
            'Latitude': p.latitude || '',
            'Longitude': p.longitude || '',
            'Precisão GPS (m)': p.gps_precisao || '',
          });
        });
      }
    });

    // 3. Create Workbook
    const wb = XLSX.utils.book_new();
    
    const wsPesquisas = XLSX.utils.json_to_sheet(pesquisasData);
    const wsItens = XLSX.utils.json_to_sheet(itensData);

    // 4. Formatter helper to apply native cell number formats and widths
    const formatWorksheet = (ws: any, dataList: any[]) => {
      if (!ws['!ref']) return;
      const range = XLSX.utils.decode_range(ws['!ref']);
      
      // Post-process cells to assign types and native formats
      for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
          const cellAddress = { c: C, r: R };
          const cellRef = XLSX.utils.encode_cell(cellAddress);
          const cell = ws[cellRef];
          if (!cell) continue;

          // Header Row (Row 0)
          if (R === 0) {
            continue;
          }

          // Get Header Name for this column
          const headerRef = XLSX.utils.encode_cell({ c: C, r: 0 });
          const header = ws[headerRef]?.v;
          if (!header) continue;

          // Check if column is currency or integer metrics and format
          if (
            header.includes('Preço') || 
            header.includes('Valor') || 
            header.includes('(R$)')
          ) {
            if (cell.v !== null && cell.v !== undefined && cell.v !== '') {
              const numVal = Number(cell.v);
              if (!isNaN(numVal)) {
                cell.t = 'n';
                cell.v = numVal;
                cell.z = 'R$ #,##0.00;[Red]-R$ #,##0.00;"-"';
              }
            }
          } else if (
            header === 'Estoque' || 
            header === 'Quantidade Itens' || 
            header.includes('GPS') || 
            header.includes('Precisão')
          ) {
            if (cell.v !== null && cell.v !== undefined && cell.v !== '') {
              const numVal = Number(cell.v);
              if (!isNaN(numVal)) {
                cell.t = 'n';
                cell.v = numVal;
                cell.z = '#,##0';
              }
            }
          }
        }
      }

      // Calculate dynamic col widths (Auto-fit)
      if (dataList.length > 0) {
        const keys = Object.keys(dataList[0]);
        ws['!cols'] = keys.map(key => {
          let maxLen = key.length;
          dataList.forEach(row => {
            const val = row[key];
            if (val !== null && val !== undefined) {
              let valStr = String(val);
              // If it's a price column, mock the formatted string length for spacing
              if (key.includes('Preço') || key.includes('Valor') || key.includes('(R$)')) {
                const numVal = Number(val);
                if (!isNaN(numVal)) {
                  valStr = `R$ ${numVal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                }
              }
              if (valStr.length > maxLen) {
                maxLen = valStr.length;
              }
            }
          });
          return { wch: Math.max(maxLen + 4, 12) }; // Padding of 4, minimum of 12
        });
      }
    };

    formatWorksheet(wsItens, itensData);
    formatWorksheet(wsPesquisas, pesquisasData);

    // Append sheets (main first so it opens by default)
    XLSX.utils.book_append_sheet(wb, wsItens, 'Itens Detalhados');
    XLSX.utils.book_append_sheet(wb, wsPesquisas, 'Resumo de Visitas');

    // 5. Download File
    XLSX.writeFile(wb, `pesquisa_mercado_export_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredUsers = usersList.filter(u => 
    u.nome.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredClientes = clientesList.filter(c => {
    const nome = c.nome_cliente || '';
    const codigo = c.codigo_cliente || '';
    const canal = c.canal || '';
    const query = searchQuery.toLowerCase();
    return (
      nome.toLowerCase().includes(query) ||
      codigo.toLowerCase().includes(query) ||
      canal.toLowerCase().includes(query)
    );
  });

  const filteredFamilias = familiasList.filter(f => 
    f.nome.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredMarcas = marcasList.filter(m => 
    m.nome.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredProdutos = produtosList.filter(p => 
    p.nome.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (p.familias && p.familias.nome.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (p.marcas && p.marcas.nome.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const tabs = [
    { id: 'pesquisas', label: 'Pesquisas', icon: <ClipboardList size={20} />, visible: true },
    { id: 'clientes', label: 'Clientes', icon: <Building size={20} />, visible: true },
    { id: 'usuarios', label: 'Usuários', icon: <Users size={20} />, visible: true },
    { id: 'familias', label: 'Famílias', icon: <FolderKanban size={20} />, visible: profile?.regra !== 'Gerente' },
    { id: 'marcas', label: 'Marcas', icon: <Tag size={20} />, visible: profile?.regra !== 'Gerente' },
    { id: 'produtos', label: 'Produtos', icon: <ShoppingBag size={20} />, visible: profile?.regra !== 'Gerente' },
    { id: 'mensagens', label: 'Mensagens', icon: <Mail size={20} />, visible: true },
    { id: 'configuracoes', label: 'Configurações', icon: <Settings size={20} />, visible: profile?.regra === 'Administrador' },
  ].filter((tab) => tab.visible);

  const activeFilters = [filterVendedor, filterCliente, filterCanal, filterSubcanal, filterFamilia, filterMarca, filterProduto].filter(Boolean).length;
  const roleLabel = [profile?.regra, canaisDoPerfil(profile?.canal).join(', ')].filter(Boolean).join(', ');

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <img src="/img/logo-guaracamp.png" alt="Guaracamp" width={360} height={247} />
          <div>
            <strong>{profile?.nome}</strong>
            <span>{roleLabel}</span>
          </div>
          <div className="admin-brand-actions">
            <AccountMenu
              name={profile?.nome}
              detail={roleLabel}
              onChangePassword={() => setShowPasswordModal(true)}
              onSignOut={signOut}
            />
          </div>
        </div>

        <nav className="admin-nav" aria-label="Seções do painel">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={(event) => {
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
                openTab(tab.id as TabType);
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.id === 'mensagens' && caixa.naoLidas.length > 0 && (
                <b className="tab-count" aria-label={`${caixa.naoLidas.length} não lidas`}>{caixa.naoLidas.length}</b>
              )}
            </button>
          ))}
        </nav>

        <div className="admin-footer">
          <DownloadApkButton />
          <button type="button" className="menu-item" onClick={() => setShowPasswordModal(true)}>
            <KeyRound size={20} aria-hidden="true" />
            <span>Alterar senha</span>
          </button>
          <button type="button" className="menu-item" onClick={signOut}>
            <LogOut size={20} aria-hidden="true" />
            <span>Sair</span>
          </button>
          <ThemeToggle />
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <h2>{tabs.find((tab) => tab.id === activeTab)?.label}</h2>
        </header>

        <div className="admin-content">

          {activeTab === 'mensagens' && profile && <Mensagens usuarioId={profile.id} caixa={caixa} regra={profile.regra} canal={profile.canal} />}

          {activeTab === 'configuracoes' && profile?.regra === 'Administrador' && <Configuracoes nome={profile.nome} />}

          {activeTab === 'pesquisas' && (
            <div className="animate-fade">

          <div className="kpis">
            <div>
              <strong>{filteredPesquisas.length}</strong>
              <span>pesquisas</span>
            </div>
            <div>
              <strong>{new Set(filteredPesquisas.map(p => p.cliente_id)).size}</strong>
              <span>clientes visitados</span>
            </div>
            <div>
              <strong>{new Set(filteredPesquisas.flatMap(p => p.pesquisa_itens?.map((item: any) => item.produto_id) || [])).size}</strong>
              <span>produtos</span>
            </div>
          </div>

          {/* B. FILTROS AVANÇADOS CARD */}
          <div className="card" style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <SlidersHorizontal size={18} aria-hidden="true" /> Filtros{activeFilters > 0 ? ` (${activeFilters})` : ''}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center' }}>
              <button 
                onClick={handleClearFilters}
                className="btn btn-text"
                style={{ width: 'auto', minHeight: 'var(--touch-min)' }}
              >
                Limpar
              </button>
              <button
                type="button"
                className="icon-action filters-toggle"
                aria-expanded={filtersOpen}
                aria-label={filtersOpen ? 'Fechar filtros' : 'Abrir filtros'}
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <ChevronDown size={22} style={{ transform: filtersOpen ? 'rotate(180deg)' : 'none', transition: 'transform var(--transition-fast)' }} />
              </button>
              </div>
            </div>

            <div className={`filters-grid filters-body${filtersOpen ? '' : ' is-closed'}`}>
              
              {/* Data Inicial */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Data Inicial</label>
                <input 
                  type="date" 
                  className="input-field" 
                  value={filterStartDate} 
                  onChange={e => { setFilterStartDate(e.target.value); setCurrentPagePesquisas(1); }} 
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                />
              </div>

              {/* Data Final */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Data Final</label>
                <input 
                  type="date" 
                  className="input-field" 
                  value={filterEndDate} 
                  onChange={e => { setFilterEndDate(e.target.value); setCurrentPagePesquisas(1); }} 
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                />
              </div>

              {/* Vendedor */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Vendedor</label>
                <select 
                  className="input-field" 
                  value={filterVendedor} 
                  onChange={e => { setFilterVendedor(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todos</option>
                  {usersList.filter(u => u.regra === 'Vendedor').map(u => (
                    <option key={u.id} value={u.id}>{u.nome}</option>
                  ))}
                </select>
              </div>

              {/* Cliente */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Cliente (Nome/Código)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Filtrar cliente..."
                  value={filterCliente}
                  onChange={e => { setFilterCliente(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                />
              </div>

              {/* Canal */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Canal</label>
                <select 
                  className="input-field" 
                  value={filterCanal} 
                  onChange={e => { setFilterCanal(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todos</option>
                  {Array.from(new Set(clientesList.map(c => c.canal).filter(Boolean))).map(canal => (
                    <option key={canal} value={canal}>{canal}</option>
                  ))}
                </select>
              </div>

              {/* Subcanal */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Subcanal</label>
                <select 
                  className="input-field" 
                  value={filterSubcanal} 
                  onChange={e => { setFilterSubcanal(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todos</option>
                  {Array.from(new Set(clientesList.map(c => c.subcanal).filter(Boolean))).map(subcanal => (
                    <option key={subcanal} value={subcanal}>{subcanal}</option>
                  ))}
                </select>
              </div>

              {/* Família */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Família</label>
                <select 
                  className="input-field" 
                  value={filterFamilia} 
                  onChange={e => { setFilterFamilia(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todas</option>
                  {familiasList.map(f => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </div>

              {/* Marca */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Marca</label>
                <select 
                  className="input-field" 
                  value={filterMarca} 
                  onChange={e => { setFilterMarca(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todas</option>
                  {marcasList.map(m => (
                    <option key={m.id} value={m.id}>{m.nome}</option>
                  ))}
                </select>
              </div>

              {/* Produto */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label text-xs">Produto</label>
                <select 
                  className="input-field" 
                  value={filterProduto} 
                  onChange={e => { setFilterProduto(e.target.value); setCurrentPagePesquisas(1); }}
                  style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                >
                  <option value="">Todos</option>
                  {produtosList.map(p => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
              </div>

            </div>
          </div>

          {/* C. LISTAGEM CARD */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Relação de Pesquisas ({filteredPesquisas.length})</h3>
              
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  onClick={handleExportExcel}
                  className="btn btn-secondary"
                  style={{ width: 'auto', minHeight: 'var(--touch-min)', height: 'var(--touch-min)', padding: '0 var(--space-3)', fontSize: 'var(--text-sm)', display: 'flex', gap: '6px', backgroundColor: 'var(--success-light)', color: 'var(--success)', borderColor: 'var(--primary-light)' }}
                  title="Exportar para Excel"
                >
                  <FileSpreadsheet size={14} /> Exportar Excel
                </button>
                <button 
                  onClick={loadPesquisas} 
                  className="icon-action" aria-label="Atualizar"
                >
                  <RefreshCw size={16} className={loadingPesquisas ? 'spin' : ''} />
                </button>
              </div>
            </div>

            {pesquisasQuery.isPending ? (
              <SkeletonList rows={5} />
            ) : filteredPesquisas.length === 0 ? (
              <p className="text-muted text-sm text-center py-4">Nenhuma pesquisa correspondente encontrada.</p>
            ) : (
              <>
                <div style={{ overflowX: 'auto', margin: '0 -18px' }}>
                  <table className="survey-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                        <th style={{ padding: '10px 18px', textAlign: 'left', fontWeight: '600' }}>Data/Hora</th>
                        <th style={{ padding: '10px 18px', textAlign: 'left', fontWeight: '600' }}>Vendedor</th>
                        <th style={{ padding: '10px 18px', textAlign: 'left', fontWeight: '600' }}>Cliente</th>
                        <th style={{ padding: '10px 18px', textAlign: 'left', fontWeight: '600' }}>Canal/Subcanal</th>
                        <th style={{ padding: '10px 18px', textAlign: 'center', fontWeight: '600' }}>Itens</th>
                        <th style={{ padding: '10px 18px', textAlign: 'center', fontWeight: '600' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedPesquisas.map((survey) => (
                        <tr 
                          key={survey.id}
                          onClick={() => setSelectedSurvey(survey)}
                          className="suggestion-item"
                          style={{ borderBottom: '1px solid var(--border-color)', cursor: 'pointer', transition: 'background-color var(--transition-fast)' }}
                        >
                          <td style={{ padding: '12px 18px' }}>
                            <div style={{ fontWeight: '500' }}>{new Date(survey.data_hora).toLocaleDateString('pt-BR')}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{new Date(survey.data_hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                          </td>
                          <td style={{ padding: '12px 18px', color: 'var(--text-primary)' }}>{survey.perfis?.nome || 'Vendedor'}</td>
                          <td style={{ padding: '12px 18px' }}>
                            <div style={{ fontWeight: '600' }}>{survey.clientes?.nome_cliente || 'N/A'}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Código: {survey.clientes?.codigo_cliente || 'N/A'}</div>
                          </td>
                          <td style={{ padding: '12px 18px' }}>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              <span className="badge badge-admin" style={{ fontSize: '0.65rem', padding: '1px 5px' }}>{survey.clientes?.canal || 'Canal'}</span>
                              <span className="badge badge-vendedor" style={{ fontSize: '0.65rem', padding: '1px 5px' }}>{survey.clientes?.subcanal || 'Subcanal'}</span>
                            </div>
                          </td>
                          <td style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 'bold' }}>{survey.pesquisa_itens?.length || 0}</td>
                          <td style={{ padding: '12px 18px', textAlign: 'center' }}>
                            <span className="badge badge-propria">
                              Concluída
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {totalPagesPesquisas > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                    <button 
                      onClick={() => setCurrentPagePesquisas(p => Math.max(p - 1, 1))}
                      disabled={currentPagePesquisas === 1}
                      className="btn btn-secondary"
                      style={{ width: 'auto', minHeight: 'auto', padding: '6px 12px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <ChevronLeft size={14} /> Anterior
                    </button>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Página <strong>{currentPagePesquisas}</strong> de <strong>{totalPagesPesquisas}</strong>
                    </span>
                    <button 
                      onClick={() => setCurrentPagePesquisas(p => Math.min(p + 1, totalPagesPesquisas))}
                      disabled={currentPagePesquisas === totalPagesPesquisas}
                      className="btn btn-secondary"
                      style={{ width: 'auto', minHeight: 'auto', padding: '6px 12px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      Próximo <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

        </div>
      )}

      {/* 1. TAB USUARIOS */}
      {activeTab === 'usuarios' && (
        <div className="animate-fade dashboard-grid">
          {profile?.regra !== 'Gerente' && (
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Cadastrar Novo Acesso</h3>
            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Nome Completo</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Nome do usuário" 
                  value={userNome}
                  onChange={e => setUserNome(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Login (Sem espaços)</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="vendedor01" 
                    value={userUsername}
                    onChange={e => setUserUsername(e.target.value)}
                    autoCapitalize="none"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Senha (Min. 6 d.)</label>
                  <input 
                    type="password" 
                    className="input-field" 
                    placeholder="Senha123" 
                    value={userPassword}
                    onChange={e => setUserPassword(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Regra de Acesso (Função)</label>
                <select 
                  className="input-field" 
                  value={userRegra} 
                  onChange={e => {
                    setUserRegra(e.target.value as UserRole);
                    setUserCanal('');
                    setUserGerenteId('');
                  }}
                >
                  <option value="Vendedor">Vendedor (Realiza Pesquisas)</option>
                  <option value="Gerente">Gerente (Acompanha Equipe)</option>
                  <option value="Administrador">Administrador (Acesso Total)</option>
                </select>
              </div>
                  {userRegra === 'Vendedor' && (
                <div className="form-group animate-fade">
                  <label className="form-label">Canal</label>
                  <select
                    className="input-field"
                    value={userCanal}
                    onChange={e => {
                      setUserCanal(e.target.value);
                      setUserGerenteId('');
                    }}
                    required
                  >
                    <option value="">Selecione o Canal</option>
                    {SELLER_CHANNELS.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              )}
                  {userRegra === 'Gerente' && (
                <div className="form-group animate-fade">
                  <label className="form-label">Canais</label>
                  <CanaisDoGerente value={userCanal} onChange={setUserCanal} />
                </div>
              )}
                  {userRegra === 'Vendedor' && (
                <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <CarteiraPicker selected={userCarteiras} options={zonaOptions} onChange={setUserCarteiras} />
                <div className="form-group">
                  <label className="form-label">Gerente Responsável</label>
                  <select
                    className="input-field"
                    value={userGerenteId}
                    onChange={e => setUserGerenteId(e.target.value)}
                  >
                    <option value="">{userCanal && gerentesDoCanal(usersList, userCanal).length === 0 ? 'Nenhum gerente neste canal' : 'Sem Gerente'}</option>
                    {gerentesDoCanal(usersList, userCanal).map(u => (
                      <option key={u.id} value={u.id}>{u.nome}</option>
                    ))}
                  </select>
                </div>
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={loading}>
                Salvar Acesso
              </button>
            </form>
          </div>
          )}

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>{profile?.regra === 'Gerente' ? `Vendedores de ${canaisDoPerfil(profile.canal).join(', ') || 'seus canais'}` : 'Usuários Cadastrados'}</h3>
              <button onClick={loadUsers} className="icon-action" aria-label="Atualizar">
                <RefreshCw size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                type="text" 
                className="input-field" 
                placeholder="Pesquisar usuários..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px', height: '44px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto' }}>
              {usersQuery.isPending ? (
                <SkeletonList rows={4} />
              ) : filteredUsers.length === 0 ? (
                <p className="text-muted text-sm text-center py-2">Nenhum usuário cadastrado.</p>
              ) : (
                filteredUsers.map((u: any) => {
                  // Mapped channels (subchannels/regions) to show as badges
                  let displayCanais: string[] = [];
                  if ((u.regra === 'Vendedor' || u.regra === 'Gerente') && u.canal) {
                    displayCanais = canaisDoPerfil(u.canal);
                  }

                  return (
                    <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', backgroundColor: 'var(--bg-tertiary)', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div className="font-semibold text-sm">{u.nome}</div>
                        <div className="text-xs text-secondary">
                          Login: @{u.username}
                          {(u.regra === 'Vendedor' || u.regra === 'Gerente') && u.canal && ` • Canal: ${canaisDoPerfil(u.canal).join(', ')}`}
                          {u.regra === 'Vendedor' && (
                            <>
                              {Array.isArray(u.carteiras) && u.carteiras.length > 0 && ` • Carteiras: ${u.carteiras.join(', ')}`}
                              {u.gerente_id && ` • Gerente: ${usersList.find((g: any) => g.id === u.gerente_id)?.nome || 'Carregando...'}`}
                            </>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className={`badge badge-${u.regra.toLowerCase()}`}>
                          {u.regra}
                        </span>
                        {displayCanais.map(canal => (
                          <span 
                            key={canal} 
                            className="badge" 
                            style={{ 
                              fontSize: '0.65rem', 
                              padding: '2px 6px',
                              backgroundColor: 'var(--primary-light)',
                              color: 'var(--primary)'
                            }}
                          >
                            {canal}
                          </span>
                        ))}
                        {profile?.regra !== 'Gerente' && (
                          <>
                        <button 
                          onClick={() => startEditing('usuarios', u)} 
                          className="icon-action"
                          title="Editar"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button 
                          onClick={() => handleDeleteItem('usuarios', u.id, u.nome)} 
                          className="icon-action is-danger"
                          title="Excluir"
                        >
                          <Trash2 size={16} />
                        </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. TAB CLIENTES */}
      {activeTab === 'clientes' && (
        <div className={`animate-fade ${profile?.regra !== 'Gerente' ? 'dashboard-grid' : ''}`}>
          {profile?.regra !== 'Gerente' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="card">
                <h3 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Cadastrar Novo Cliente</h3>
                <form onSubmit={handleCreateCliente} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Código Cliente</label>
                      <input 
                        type="text" 
                        className="input-field" 
                        placeholder="Código" 
                        value={cliCodigo}
                        onChange={e => setCliCodigo(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Nome Cliente</label>
                      <input 
                        type="text" 
                        className="input-field" 
                        placeholder="Nome Fantasia" 
                        value={cliNome}
                        onChange={e => setCliNome(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Canal</label>
                      <input 
                        type="text" 
                        className="input-field" 
                        placeholder="Ex: Supermercado" 
                        value={cliCanal}
                        onChange={e => setCliCanal(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Subcanal</label>
                      <input 
                        type="text" 
                        className="input-field" 
                        placeholder="Ex: Mercadinho" 
                        value={cliSubcanal}
                        onChange={e => setCliSubcanal(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Zona (carteira)</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Ex: Carteira Centro"
                      value={cliZona}
                      onChange={e => setCliZona(e.target.value)}
                    />
                  </div>
                  <DiaVisitaCampo value={cliDia} onChange={setCliDia} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0' }}>
                    <input 
                      type="checkbox" 
                      id="cliAtivo" 
                      checked={cliAtivo} 
                      onChange={e => setCliAtivo(e.target.checked)} 
                      style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }}
                    />
                    <label htmlFor="cliAtivo" className="form-label" style={{ marginBottom: 0, cursor: 'pointer' }}>Cliente Ativo</label>
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={loading}>
                    Salvar Cliente
                  </button>
                </form>
              </div>

              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <FileSpreadsheet size={20} color="var(--success)" />
                  <h3 style={{ fontSize: '1.1rem' }}>Importar via Planilha</h3>
                </div>
                
                <p className="text-secondary text-sm" style={{ marginBottom: '16px', lineHeight: '1.4', textAlign: 'left' }}>
                  Suba uma planilha (<strong>.xlsx</strong>, <strong>.xls</strong> ou <strong>.csv</strong>) contendo as colunas: <br />
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px', marginRight: '4px' }}>Código</code> 
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px', marginRight: '4px' }}>Nome</code> 
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px', marginRight: '4px' }}>Canal</code> 
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px', marginRight: '4px' }}>Subcanal</code>
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px', marginRight: '4px' }}>Zona</code>
                  <code style={{ fontSize: '0.8rem', padding: '2px 4px' }}>Dia de visita</code> (ex.: SEG1, SEG2).
                </p>

                <div style={{ position: 'relative' }}>
                  <input 
                    type="file" 
                    accept=".xlsx, .xls, .csv" 
                    onChange={handleExcelUpload}
                    disabled={loading}
                    id="excel-file-input"
                    style={{ display: 'none' }}
                  />
                  <label 
                    htmlFor="excel-file-input"
                    className="btn btn-secondary"
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      cursor: 'pointer',
                      border: '1.5px dashed var(--border-color)',
                      backgroundColor: 'var(--bg-tertiary)',
                      minHeight: '48px'
                    }}
                  >
                    {importingExcel ? (
                      <RefreshCw className="spin" size={18} />
                    ) : (
                      <>
                        <Plus size={18} />
                        Selecionar Planilha Excel
                      </>
                    )}
                  </label>
                </div>
              </div>
            </div>
          ) : null}

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Clientes Cadastrados</h3>
              <button onClick={() => loadClientes()} className="icon-action" aria-label="Atualizar">
                <RefreshCw size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                type="text" 
                className="input-field" 
                placeholder="Pesquisar por nome ou código..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px', height: '44px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto' }}>
              {clientesQuery.isPending ? (
                <SkeletonList rows={4} />
              ) : filteredClientes.length === 0 ? (
                <p className="text-muted text-sm text-center py-2">Nenhum cliente cadastrado.</p>
              ) : (
                filteredClientes.map((c: any) => (
                  <div 
                    key={c.id} 
                    onClick={() => handleOpenClientDetails(c)}
                    className="suggestion-item"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', backgroundColor: 'var(--bg-tertiary)', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--border-color)', cursor: 'pointer', transition: 'background-color var(--transition-fast)' }}
                  >
                    <div>
                      <div className="font-semibold text-sm">{c.nome_cliente}</div>
                      <div className="text-xs text-secondary">
                        Cód: {c.codigo_cliente} | {c.canal} ({c.subcanal}){c.zona ? ` | Zona: ${c.zona}` : ''}{c.dia_visita ? ` | ${c.dia_visita}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }} onClick={e => e.stopPropagation()}>
                      <span className={`badge ${c.ativo ? 'badge-propria' : 'badge-concorrente'}`}>
                        {c.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                      {profile?.regra === 'Administrador' && (
                        <button 
                          onClick={() => handleDeleteItem('clientes', c.id, c.nome_cliente)} 
                          className="icon-action is-danger"
                          title="Excluir"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. TAB FAMILIAS */}
      {activeTab === 'familias' && (
        <div className="animate-fade dashboard-grid">
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Cadastrar Nova Família</h3>
            <form onSubmit={handleCreateFamilia} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label className="form-label">Nome da Família</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Ex: Guaraná" 
                  value={famNome}
                  onChange={e => setFamNome(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: 'auto', minHeight: '46px' }} disabled={loading}>
                <Plus size={18} />
              </button>
            </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Famílias Cadastradas</h3>
              <button onClick={loadFamilias} className="icon-action" aria-label="Atualizar">
                <RefreshCw size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                type="text" 
                className="input-field" 
                placeholder="Pesquisar famílias..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px', height: '44px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto' }}>
              {familiasQuery.isPending ? (
                <SkeletonList rows={4} />
              ) : filteredFamilias.length === 0 ? (
                <p className="text-muted text-sm text-center py-2">Nenhuma família cadastrada.</p>
              ) : (
                filteredFamilias.map((f: any) => (
                  <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', backgroundColor: 'var(--bg-tertiary)', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.875rem', fontWeight: '500' }}>
                    <span>{f.nome}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button 
                        onClick={() => startEditing('familias', f)} 
                        className="icon-action"
                        title="Editar"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button 
                        onClick={() => handleDeleteItem('familias', f.id, f.nome)} 
                        className="icon-action is-danger"
                        title="Excluir"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. TAB MARCAS */}
      {activeTab === 'marcas' && (
        <div className="animate-fade dashboard-grid">
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Cadastrar Nova Marca</h3>
            <form onSubmit={handleCreateMarca} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Nome da Marca</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Ex: Coca-Cola ou Guaracamp" 
                  value={marcaNome}
                  onChange={e => setMarcaNome(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input 
                  type="checkbox" 
                  id="marcaConcorrente" 
                  checked={marcaConcorrente} 
                  onChange={e => setMarcaConcorrente(e.target.checked)} 
                  style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }}
                />
                <label htmlFor="marcaConcorrente" className="form-label" style={{ marginBottom: 0, cursor: 'pointer' }}>
                  É Concorrente?
                </label>
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                Salvar Marca
              </button>
            </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Marcas Cadastradas</h3>
              <button onClick={loadMarcas} className="icon-action" aria-label="Atualizar">
                <RefreshCw size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                type="text" 
                className="input-field" 
                placeholder="Pesquisar marcas..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px', height: '44px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto' }}>
              {marcasQuery.isPending ? (
                <SkeletonList rows={4} />
              ) : filteredMarcas.length === 0 ? (
                <p className="text-muted text-sm text-center py-2">Nenhuma marca cadastrada.</p>
              ) : (
                filteredMarcas.map((m: any) => (
                  <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', backgroundColor: 'var(--bg-tertiary)', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--border-color)' }}>
                    <div className="font-semibold text-sm">{m.nome}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className={`badge ${m.eh_concorrente ? 'badge-concorrente' : 'badge-propria'}`}>
                        {m.eh_concorrente ? 'Concorrente' : 'Própria'}
                      </span>
                      <button 
                        onClick={() => startEditing('marcas', m)} 
                        className="icon-action"
                        title="Editar"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button 
                        onClick={() => handleDeleteItem('marcas', m.id, m.nome)} 
                        className="icon-action is-danger"
                        title="Excluir"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. TAB PRODUTOS */}
      {activeTab === 'produtos' && (
        <div className="animate-fade dashboard-grid">
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Cadastrar Novo Produto</h3>
            <form onSubmit={handleCreateProduto} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Nome do Produto</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Ex: Guaracamp 290ml" 
                  value={prodNome}
                  onChange={e => setProdNome(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Família</label>
                  <select 
                    className="input-field" 
                    value={prodFamiliaId} 
                    onChange={e => setProdFamiliaId(e.target.value)}
                  >
                    <option value="">Selecionar...</option>
                    {familiasList.map(f => (
                      <option key={f.id} value={f.id}>{f.nome}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Marca</label>
                  <select 
                    className="input-field" 
                    value={prodMarcaId} 
                    onChange={e => setProdMarcaId(e.target.value)}
                  >
                    <option value="">Selecionar...</option>
                    {marcasList.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.nome} ({m.eh_concorrente ? 'Concorrente' : 'Própria'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input 
                  type="checkbox" 
                  id="prodAtivo" 
                  checked={prodAtivo} 
                  onChange={e => setProdAtivo(e.target.checked)} 
                  style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }}
                />
                <label htmlFor="prodAtivo" className="form-label" style={{ marginBottom: 0, cursor: 'pointer' }}>
                  Produto Ativo
                </label>
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                Salvar Produto
              </button>
            </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Produtos Cadastrados</h3>
              <button onClick={loadProdutos} className="icon-action" aria-label="Atualizar">
                <RefreshCw size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                type="text" 
                className="input-field" 
                placeholder="Pesquisar por produto, família ou marca..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px', height: '44px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto' }}>
              {produtosQuery.isPending ? (
                <SkeletonList rows={4} />
              ) : filteredProdutos.length === 0 ? (
                <p className="text-muted text-sm text-center py-2">Nenhum produto cadastrado.</p>
              ) : (
                filteredProdutos.map((p: any) => (
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', backgroundColor: 'var(--bg-tertiary)', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div className="font-semibold text-sm">{p.nome}</div>
                      <div className="text-xs text-secondary">
                        Família: {p.familias?.nome || 'N/A'} | Marca: {p.marcas?.nome || 'N/A'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className={`badge ${p.ativo ? 'badge-gerente' : 'badge-concorrente'}`}>
                        {p.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                      <button 
                        onClick={() => startEditing('produtos', p)} 
                        className="icon-action"
                        title="Editar"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button 
                        onClick={() => handleDeleteItem('produtos', p.id, p.nome)} 
                        className="icon-action is-danger"
                        title="Excluir"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

        </div>
      </main>

      {/* EDITING GENERIC MODAL */}
      {editingItem && (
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
          zIndex: 1000,
          padding: '16px'
        }}>
          <div className="card animate-fade" style={{ width: '100%', maxWidth: '400px', margin: 0, maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--primary)', textAlign: 'left' }}>
            <h3 style={{ fontSize: '1.2rem', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              Editar {editingItem.type === 'usuarios' ? 'Usuário' : editingItem.type === 'clientes' ? 'Cliente' : editingItem.type === 'familias' ? 'Família' : editingItem.type === 'marcas' ? 'Marca' : 'Produto'}
            </h3>

            <form onSubmit={handleUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              
              {/* FIELDS DYNAMIC RENDERING */}
              {editingItem.type === 'usuarios' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nome Completo</label>
                    <input type="text" className="input-field" value={editName} onChange={e => setEditName(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Login (Não alterável)</label>
                    <input type="text" className="input-field" value={editingItem.data.username} disabled />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Função</label>
                    <select className="input-field" value={editField2} onChange={e => {
                      setEditField2(e.target.value);
                      setEditUserCanal('');
                      setEditUserGerenteId('');
                    }}>
                      <option value="Vendedor">Vendedor</option>
                      <option value="Gerente">Gerente</option>
                      <option value="Administrador">Administrador</option>
                    </select>
                  </div>

                  {editField2 === 'Vendedor' && (
                    <div className="form-group">
                      <label className="form-label">Canal</label>
                      <select
                        className="input-field"
                        value={editUserCanal}
                        onChange={e => {
                          setEditUserCanal(e.target.value);
                          setEditUserGerenteId('');
                        }}
                        required
                      >
                        <option value="">Selecione o Canal</option>
                        {SELLER_CHANNELS.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {editField2 === 'Gerente' && (
                    <div className="form-group">
                      <label className="form-label">Canais</label>
                      <CanaisDoGerente value={editUserCanal} onChange={setEditUserCanal} />
                    </div>
                  )}
                  {editField2 === 'Vendedor' && (
                    <>
                      <CarteiraPicker selected={editUserCarteiras} options={zonaOptions} onChange={setEditUserCarteiras} />
                      <div className="form-group">
                        <label className="form-label">Gerente Responsável</label>
                        <select
                          className="input-field"
                          value={editUserGerenteId}
                          onChange={e => setEditUserGerenteId(e.target.value)}
                        >
                          <option value="">{editUserCanal && gerentesDoCanal(usersList, editUserCanal, editingItem.data.id).length === 0 ? 'Nenhum gerente neste canal' : 'Sem Gerente'}</option>
                          {gerentesDoCanal(usersList, editUserCanal, editingItem.data.id).map(u => (
                            <option key={u.id} value={u.id}>{u.nome} ({canaisDoPerfil(u.canal).join(', ') || 'sem canal'})</option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  <div className="form-group">
                    <label className="form-label">Nova Senha (Opcional)</label>
                    <input type="password" className="input-field" placeholder="Deixe em branco para manter" value={editField3} onChange={e => setEditField3(e.target.value)} />
                  </div>
                </>
              )}

              {editingItem.type === 'clientes' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nome Cliente</label>
                    <input type="text" className="input-field" value={editName} onChange={e => setEditName(e.target.value)} required />
                  </div>
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Código Cliente</label>
                      <input type="text" className="input-field" value={editField2} onChange={e => setEditField2(e.target.value)} required />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Canal</label>
                      <input type="text" className="input-field" value={editField3} onChange={e => setEditField3(e.target.value)} required />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Subcanal</label>
                    <input type="text" className="input-field" value={editField4} onChange={e => setEditField4(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Zona (carteira)</label>
                    <input type="text" className="input-field" value={editField5} onChange={e => setEditField5(e.target.value)} required />
                  </div>
                  <DiaVisitaCampo value={editDia} onChange={setEditDia} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input type="checkbox" id="editCheck" checked={editCheck} onChange={e => setEditCheck(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }} />
                    <label htmlFor="editCheck" className="form-label" style={{ marginBottom: 0 }}>Cliente Ativo</label>
                  </div>
                </>
              )}

              {editingItem.type === 'familias' && (
                <div className="form-group">
                  <label className="form-label">Nome da Família</label>
                  <input type="text" className="input-field" value={editName} onChange={e => setEditName(e.target.value)} required />
                </div>
              )}

              {editingItem.type === 'marcas' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nome da Marca</label>
                    <input type="text" className="input-field" value={editName} onChange={e => setEditName(e.target.value)} required />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input type="checkbox" id="editCheck" checked={editCheck} onChange={e => setEditCheck(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }} />
                    <label htmlFor="editCheck" className="form-label" style={{ marginBottom: 0 }}>É Concorrente?</label>
                  </div>
                </>
              )}

              {editingItem.type === 'produtos' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nome do Produto</label>
                    <input type="text" className="input-field" value={editName} onChange={e => setEditName(e.target.value)} required />
                  </div>
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Família</label>
                      <select className="input-field" value={editField2} onChange={e => setEditField2(e.target.value)} required>
                        {familiasList.map(f => (
                          <option key={f.id} value={f.id}>{f.nome}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Marca</label>
                      <select className="input-field" value={editField3} onChange={e => setEditField3(e.target.value)} required>
                        {marcasList.map(m => (
                          <option key={m.id} value={m.id}>{m.nome}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input type="checkbox" id="editCheck" checked={editCheck} onChange={e => setEditCheck(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }} />
                    <label htmlFor="editCheck" className="form-label" style={{ marginBottom: 0 }}>Produto Ativo</label>
                  </div>
                </>
              )}

              {/* Audit logs display */}
              {editingItem.data.criado_por && (
                <div style={{ 
                  fontSize: '0.75rem', 
                  color: 'var(--text-secondary)', 
                  marginTop: '12px', 
                  borderTop: '1px solid var(--border-color)', 
                  paddingTop: '10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}>
                  <div><strong>Criado por:</strong> {editingItem.data.criado_por} {editingItem.data.criado_em && `em ${new Date(editingItem.data.criado_em).toLocaleString('pt-BR')}`}</div>
                  {editingItem.data.editado_por && (
                    <div><strong>Editado por:</strong> {editingItem.data.editado_por} {editingItem.data.editado_em && `em ${new Date(editingItem.data.editado_em).toLocaleString('pt-BR')}`}</div>
                  )}
                </div>
              )}

              <div className="grid-2" style={{ marginTop: '12px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingItem(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETALHAMENTO DA PESQUISA MODAL */}
      {selectedSurvey && (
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
          padding: '16px'
        }}>
          <div className="card animate-fade" style={{ width: '100%', maxWidth: '720px', margin: 0, maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--primary)', textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <h3 style={{ fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                Detalhes da Pesquisa
              </h3>
              <button 
                onClick={() => setSelectedSurvey(null)} 
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              <div className="grid-2-desktop">
                {/* Informações Gerais */}
                <div style={{ backgroundColor: 'var(--bg-tertiary)', padding: '12px', borderRadius: 'var(--border-radius-md)', border: '1px solid var(--border-color)', height: '100%' }}>
                  <h4 style={{ fontSize: '0.9rem', color: 'var(--primary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Informações Gerais</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.85rem' }}>
                    <div><strong>Cliente:</strong> {selectedSurvey.clientes?.nome_cliente} <span className="text-secondary">(Cód: {selectedSurvey.clientes?.codigo_cliente})</span></div>
                    <div><strong>Canal / Subcanal:</strong> {selectedSurvey.clientes?.canal} / {selectedSurvey.clientes?.subcanal}</div>
                    <div><strong>Vendedor:</strong> {selectedSurvey.perfis?.nome} <span className="text-secondary">(@{selectedSurvey.perfis?.username})</span></div>
                    <div><strong>Data/Hora:</strong> {new Date(selectedSurvey.data_hora).toLocaleString('pt-BR')}</div>
                    {selectedSurvey.latitude && selectedSurvey.longitude ? (
                      <div>
                        <strong>GPS:</strong> {Number(selectedSurvey.latitude).toFixed(6)}, {Number(selectedSurvey.longitude).toFixed(6)}{' '}
                        <span className="text-secondary">({selectedSurvey.gps_precisao ? `Precisão: ${selectedSurvey.gps_precisao}m` : 'Sem precisão'})</span>
                      </div>
                    ) : (
                      <div><strong>GPS:</strong> Não registrado</div>
                    )}
                  </div>
                </div>

                {/* Mapa da Visita */}
                {selectedSurvey.latitude && selectedSurvey.longitude ? (
                  <div>
                    <h4 style={{ fontSize: '0.9rem', color: 'var(--primary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={16} /> Mapa da Visita
                    </h4>
                    <div style={{ width: '100%', height: '150px', borderRadius: 'var(--border-radius-md)', overflow: 'hidden', border: '1.5px solid var(--border-color)', backgroundColor: 'var(--bg-tertiary)', position: 'relative' }}>
                      <iframe
                        title="Localização da Pesquisa"
                        width="100%"
                        height="100%"
                        style={{ border: 0 }}
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(selectedSurvey.longitude)-0.003}%2C${Number(selectedSurvey.latitude)-0.003}%2C${Number(selectedSurvey.longitude)+0.003}%2C${Number(selectedSurvey.latitude)+0.003}&layer=mapnik&marker=${Number(selectedSurvey.latitude)}%2C${Number(selectedSurvey.longitude)}`}
                      />
                    </div>
                    <div style={{ marginTop: '4px', textAlign: 'right' }}>
                      <a 
                        href={`https://www.google.com/maps/search/?api=1&query=${selectedSurvey.latitude},${selectedSurvey.longitude}`} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        style={{ fontSize: '0.75rem', color: 'var(--primary)', textDecoration: 'none', fontWeight: '600' }}
                      >
                        Abrir no Google Maps ↗
                      </a>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-tertiary)', border: '1px dashed var(--border-color)', borderRadius: 'var(--border-radius-md)', height: '150px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    Sem geolocalização nesta visita
                  </div>
                )}
              </div>

              {/* Itens Coletados */}
              <div>
                <h4 style={{ fontSize: '0.9rem', color: 'var(--primary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Produtos Pesquisados ({selectedSurvey.pesquisa_itens?.length || 0})
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '250px', overflowY: 'auto', paddingRight: '4px' }}>
                  {(!selectedSurvey.pesquisa_itens || selectedSurvey.pesquisa_itens.length === 0) ? (
                    <p className="text-muted text-xs">Nenhum produto registrado nesta pesquisa.</p>
                  ) : (
                    selectedSurvey.pesquisa_itens.map((item: any) => (
                      <div key={item.id} style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius-sm)', padding: '10px', fontSize: '0.85rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>
                          <span>{item.produtos?.nome}</span>
                          <span className="badge badge-admin" style={{ fontSize: '0.65rem', padding: '1px 5px' }}>
                            {item.estoque} {item.unidade_medida}
                          </span>
                        </div>
                        <div className="text-secondary text-xs" style={{ marginBottom: '6px' }}>
                          Família: {item.produtos?.familias?.nome || 'N/A'} | Marca: {item.produtos?.marcas?.nome || 'N/A'}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', fontSize: '0.75rem', backgroundColor: 'var(--bg-tertiary)', padding: '6px', borderRadius: '4px' }}>
                          <div>
                            <div className="text-muted">Unidade</div>
                            <div style={{ fontWeight: '600', color: item.preco_unidade ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                              {item.preco_unidade ? `R$ ${Number(item.preco_unidade).toFixed(2)}` : 'N/A'}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted">Cx. Varejo</div>
                            <div style={{ fontWeight: '600', color: item.preco_caixa_varejo ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                              {item.preco_caixa_varejo ? `R$ ${Number(item.preco_caixa_varejo).toFixed(2)}` : 'N/A'}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted">Cx. Atacado</div>
                            <div style={{ fontWeight: '600', color: item.preco_caixa_atacado ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                              {item.preco_caixa_atacado ? `R$ ${Number(item.preco_caixa_atacado).toFixed(2)}` : 'N/A'}
                            </div>
                          </div>
                        </div>
                        {item.observacao && (
                          <div style={{ marginTop: '6px', fontSize: '0.75rem', color: 'var(--text-secondary)', borderTop: '1px dashed var(--border-color)', paddingTop: '4px' }}>
                            <strong>Obs:</strong> {item.observacao}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setSelectedSurvey(null)} style={{ width: 'auto', minHeight: 'auto', padding: '8px 16px' }}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETALHAMENTO DO CLIENTE (CRM) MODAL */}
      {selectedClientDetails && (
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
          zIndex: 1000,
          padding: '16px'
        }}>
          <div className="card animate-fade" style={{ width: '100%', maxWidth: '720px', margin: 0, maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--primary)', textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <div>
                <span className="badge badge-gerente" style={{ marginBottom: '4px' }}>CRM Cliente</span>
                <h3 style={{ fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                  {selectedClientDetails.nome_cliente}
                </h3>
              </div>
              <button 
                onClick={() => setSelectedClientDetails(null)} 
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Sub-tabs */}
            <div style={{ display: 'flex', gap: '4px', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
              {(['cadastro', 'historico', 'precos'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setClientSubTab(tab)}
                  style={{
                    flex: 1,
                    background: 'transparent',
                    border: 'none',
                    borderBottom: clientSubTab === tab ? '2.5px solid var(--primary)' : '2.5px solid transparent',
                    color: clientSubTab === tab ? 'var(--primary)' : 'var(--text-secondary)',
                    padding: '8px 0',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  {tab === 'cadastro' ? 'Cadastro' : tab === 'historico' ? 'Histórico' : 'Preços'}
                </button>
              ))}
            </div>

            {/* Tab: Cadastro */}
            {clientSubTab === 'cadastro' && (
              <form onSubmit={handleUpdateClientDetails} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label text-xs">Nome Fantasia</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    value={clientEditNome} 
                    onChange={e => setClientEditNome(e.target.value)} 
                    disabled={profile?.regra !== 'Administrador'}
                    required 
                    style={{ height: '40px', padding: '8px 12px', fontSize: '0.9rem' }}
                  />
                </div>
                <div className="grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label text-xs">Código Cliente</label>
                    <input 
                      type="text" 
                      className="input-field" 
                      value={clientEditCodigo} 
                      onChange={e => setClientEditCodigo(e.target.value)} 
                      disabled={profile?.regra !== 'Administrador'}
                      required 
                      style={{ height: '40px', padding: '8px 12px', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label text-xs">Canal</label>
                    <input 
                      type="text" 
                      className="input-field" 
                      value={clientEditCanal} 
                      onChange={e => setClientEditCanal(e.target.value)} 
                      disabled={profile?.regra !== 'Administrador'}
                      required 
                      style={{ height: '40px', padding: '8px 12px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
                <div className="grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label text-xs">Subcanal</label>
                    <input 
                      type="text" 
                      className="input-field" 
                      value={clientEditSubcanal} 
                      onChange={e => setClientEditSubcanal(e.target.value)} 
                      disabled={profile?.regra !== 'Administrador'}
                      required 
                      style={{ height: '40px', padding: '8px 12px', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label text-xs">Zona (carteira)</label>
                    <input
                      type="text"
                      className="input-field"
                      value={clientEditZona}
                      onChange={e => setClientEditZona(e.target.value)}
                      disabled={profile?.regra !== 'Administrador'}
                      required
                      style={{ height: '40px', padding: '8px 12px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
                <DiaVisitaCampo value={clientEditDia} onChange={setClientEditDia} disabled={profile?.regra !== 'Administrador'} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0' }}>
                  <input 
                    type="checkbox" 
                    id="clientEditAtivo" 
                    checked={clientEditAtivo} 
                    onChange={e => setClientEditAtivo(e.target.checked)} 
                    disabled={profile?.regra !== 'Administrador'}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }} 
                  />
                  <label htmlFor="clientEditAtivo" className="form-label" style={{ marginBottom: 0, cursor: profile?.regra === 'Administrador' ? 'pointer' : 'default' }}>
                    Cliente Ativo
                  </label>
                </div>

                {/* Audit footer */}
                {selectedClientDetails.criado_por && (
                  <div style={{ 
                    fontSize: '0.75rem', 
                    color: 'var(--text-secondary)', 
                    marginTop: '8px', 
                    borderTop: '1px solid var(--border-color)', 
                    paddingTop: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}>
                    <div><strong>Criado por:</strong> {selectedClientDetails.criado_por} {selectedClientDetails.criado_em && `em ${new Date(selectedClientDetails.criado_em).toLocaleString('pt-BR')}`}</div>
                    {selectedClientDetails.editado_por && (
                      <div><strong>Editado por:</strong> {selectedClientDetails.editado_por} {selectedClientDetails.editado_em && `em ${new Date(selectedClientDetails.editado_em).toLocaleString('pt-BR')}`}</div>
                    )}
                  </div>
                )}

                {profile?.regra === 'Administrador' && (
                  <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: '8px', minHeight: '40px' }}>
                    Salvar Alterações
                  </button>
                )}
              </form>
            )}

            {/* Tab: Histórico de Pesquisas */}
            {clientSubTab === 'historico' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {loadingClientHistory ? (
                  <SkeletonList rows={3} height={48} />
                ) : clientHistory.length === 0 ? (
                  <p className="text-muted text-sm text-center py-4">Nenhuma pesquisa realizada para este cliente.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'min(62vh, 620px)', overflowY: 'auto', paddingRight: '4px' }}>
                    {clientHistory.map(survey => (
                      <div
                        key={survey.id}
                        onClick={() => setSelectedSurvey(survey)}
                        className="suggestion-item"
                        style={{
                          backgroundColor: 'var(--bg-tertiary)',
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--border-radius-sm)',
                          padding: '10px',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.85rem'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: '600' }}>
                            {new Date(survey.data_hora).toLocaleDateString('pt-BR')} às {new Date(survey.data_hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                          <div className="text-secondary text-xs">Vendedor: {survey.perfis?.nome || 'N/A'}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span className="badge badge-admin" style={{ fontSize: '0.7rem' }}>
                            {survey.pesquisa_itens?.length || 0} itens
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab: Evolução de Preços */}
            {clientSubTab === 'precos' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label text-xs">Produto para Análise</label>
                  <select
                    className="input-field"
                    value={selectedClientProductId}
                    onChange={e => setSelectedClientProductId(e.target.value)}
                    style={{ height: '44px', padding: '6px 12px', fontSize: '0.9rem' }}
                  >
                    <option value="">Selecionar produto...</option>
                    {produtosList.map(p => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                  </select>
                </div>

                {selectedClientProductId ? (() => {
                  const history = clientHistory
                    .flatMap(survey => {
                      const item = survey.pesquisa_itens?.find((i: any) => i.produto_id === selectedClientProductId);
                      if (!item) return [];
                      return [{
                        id: survey.id,
                        data_hora: survey.data_hora,
                        vendedor: survey.perfis?.nome || 'Desconhecido',
                        preco_unidade: item.preco_unidade,
                        preco_caixa_varejo: item.preco_caixa_varejo,
                        preco_caixa_atacado: item.preco_caixa_atacado
                      }];
                    })
                    .sort((a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime());

                  if (history.length === 0) {
                    return <p className="text-muted text-sm text-center py-4">Sem registros de preço para este produto neste cliente.</p>;
                  }

                  return (
                    <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius-sm)' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
                        <thead>
                          <tr style={{ backgroundColor: 'var(--bg-tertiary)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                            <th style={{ padding: '6px 10px', fontWeight: '600' }}>Data</th>
                            <th style={{ padding: '6px 10px', fontWeight: '600' }}>Vendedor</th>
                            <th style={{ padding: '6px 10px', fontWeight: '600', textAlign: 'right' }}>Un.</th>
                            <th style={{ padding: '6px 10px', fontWeight: '600', textAlign: 'right' }}>Cx. Var</th>
                            <th style={{ padding: '6px 10px', fontWeight: '600', textAlign: 'right' }}>Cx. Atac</th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.map((record, index) => (
                            <tr key={index} style={{ borderBottom: '1px solid var(--border-color)' }}>
                              <td style={{ padding: '8px 10px', fontWeight: '500' }}>
                                {new Date(record.data_hora).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                              </td>
                              <td style={{ padding: '8px 10px', color: 'var(--text-secondary)', maxWidth: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={record.vendedor}>
                                {record.vendedor}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                {record.preco_unidade ? `R$ ${Number(record.preco_unidade).toFixed(2)}` : '-'}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                {record.preco_caixa_varejo ? `R$ ${Number(record.preco_caixa_varejo).toFixed(2)}` : '-'}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                {record.preco_caixa_atacado ? `R$ ${Number(record.preco_caixa_atacado).toFixed(2)}` : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })() : (
                  <p className="text-muted text-xs text-center py-4">Selecione um produto para visualizar a variação dos preços.</p>
                )}
              </div>
            )}

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setSelectedClientDetails(null)} style={{ width: 'auto', minHeight: 'auto', padding: '8px 16px' }}>
                Fechar
              </button>
            </div>
          </div>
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
          zIndex: 1200,
          padding: '16px'
        }}>
          <div className="card animate-fade" style={{ width: '100%', maxWidth: '400px', margin: 0, border: '1px solid var(--primary)', textAlign: 'left' }}>
            <h3 style={{ fontSize: '1.2rem', marginBottom: '16px', color: 'var(--text-primary)' }}>
              Alterar Senha
            </h3>
            <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Nova Senha (Mín. 6 d.)</label>
                <input
                  type="password"
                  className="input-field"
                  placeholder="Sua nova senha"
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
                  placeholder="Confirme a nova senha"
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
                  padding: '8px 10px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none'
                }}>
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div style={{
                  color: 'var(--success)',
                  fontSize: '0.8rem',
                  backgroundColor: 'var(--success-light)',
                  padding: '8px 10px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none'
                }}>
                  {passwordSuccess}
                </div>
              )}

              <div className="grid-2" style={{ marginTop: '8px' }}>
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
                  style={{ minHeight: '40px' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={passwordLoading}
                  style={{ minHeight: '40px' }}
                >
                  {passwordLoading ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminDashboard: React.FC = () => (
  <QueryClientProvider client={adminQueryClient}>
    <AdminDashboardScreen />
  </QueryClientProvider>
);
