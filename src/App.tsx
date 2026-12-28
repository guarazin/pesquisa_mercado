import React, { lazy, Suspense, useEffect } from 'react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { Login } from './views/Login';
import { persistAppStorage } from './services/nativeUi';
import { loadPanel, loadSeller } from './services/screens';

const ScreenFailed: React.FC = () => (
  <div style={{ padding: 'var(--space-8) var(--space-5)', textAlign: 'center', margin: 'auto' }}>
    <h2 style={{ marginBottom: 'var(--space-2)' }}>Não deu para abrir esta tela</h2>
    <p className="text-secondary" style={{ marginBottom: 'var(--space-5)' }}>Verifique a internet e tente de novo.</p>
    <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
  </div>
);

const AdminDashboard = lazy(() => loadPanel()
  .then((module) => ({ default: module.AdminDashboard }))
  .catch(() => ({ default: ScreenFailed })));
const PesquisaFluxo = lazy(() => loadSeller()
  .then((module) => ({ default: module.PesquisaFluxo }))
  .catch(() => ({ default: ScreenFailed })));

const SessionLoading: React.FC = () => (
  <div style={{
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100dvh',
    gap: '20px',
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    transition: 'background-color 0.3s ease'
  }}>
    <img src="/img/logo-guaracamp.png" alt="Guaracamp" width={360} height={247} style={{ width: '168px', height: 'auto' }} />
    <div role="status" aria-label="Carregando" style={{ width: 'min(240px, 70%)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="skeleton" style={{ height: '14px' }} />
      <div className="skeleton" style={{ height: '14px', width: '68%', margin: '0 auto' }} />
    </div>
  </div>
);

const AppToaster: React.FC = () => {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="top-center" duration={3200} closeButton />;
};

const AppContent: React.FC = () => {
  const { profile, loading, signOut } = useAuth();

  if (loading) {
    return <SessionLoading />;
  }

  // 2. Unauthenticated -> Login Screen
  if (!profile) {
    return <Login />;
  }

  // 3. Authenticated -> Role Based Rendering
  if (profile.regra === 'Administrador' || profile.regra === 'Gerente') {
    return (
      <Suspense fallback={<SessionLoading />}>
        <AdminDashboard />
      </Suspense>
    );
  }

  if (profile.regra === 'Vendedor') {
    return (
      <Suspense fallback={<SessionLoading />}>
        <PesquisaFluxo />
      </Suspense>
    );
  }

  // Fallback
  return (
    <div style={{ padding: '24px', textAlign: 'center' }}>
      <p>Perfil sem regra definida. Contate o administrador.</p>
      <button onClick={signOut} className="btn btn-primary mt-4">Sair</button>
    </div>
  );
};

const App: React.FC = () => {
  useEffect(() => {
    persistAppStorage();
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider>
        <AppToaster />
        <AppContent />
      </ThemeProvider>
    </AuthProvider>
  );
};

export default App;
