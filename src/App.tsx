import React, { lazy, Suspense, useEffect } from 'react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { Login } from './views/Login';
import { persistAppStorage } from './services/nativeUi';

const AdminDashboard = lazy(() =>
  import('./views/AdminDashboard').then((module) => ({ default: module.AdminDashboard }))
);
const PesquisaFluxo = lazy(() =>
  import('./views/PesquisaFluxo').then((module) => ({ default: module.PesquisaFluxo }))
);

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
    <div style={{
      position: 'relative',
      width: '80px',
      height: '80px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
      <img
        src="/img/Logo Guaracamp.png"
        alt="Logo Guaracamp"
        style={{
          maxWidth: '100%',
          maxHeight: '100%',
          objectFit: 'contain',
          filter: 'drop-shadow(0px 0px 12px rgba(16, 185, 129, 0.4))'
        }}
      />
    </div>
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
