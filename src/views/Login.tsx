import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Eye, EyeOff, Lock, RefreshCw, User, AlertCircle } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { DownloadApkButton } from '../components/DownloadApkButton';
import { GuaranaBranch, LabelEdge, LoginBubbles } from '../components/LoginScene';

export const Login: React.FC = () => {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setErrorMsg('Por favor, informe seu usuário de login.');
      return;
    }
    if (!password) {
      setErrorMsg('Por favor, informe sua senha.');
      return;
    }

    try {
      setIsSubmitting(true);
      const { error } = await signIn(cleanUsername, password);
      
      if (error) {
        if (error.message.includes('Invalid login credentials')) {
          setErrorMsg('Usuário ou senha incorretos.');
        } else if (error.message.includes('Failed to fetch')) {
          setErrorMsg('Erro de conexão. Verifique sua internet.');
        } else {
          setErrorMsg(`Erro ao acessar: ${error.message}`);
        }
      }
    } catch (err) {
      setErrorMsg('Ocorreu um erro inesperado no login.');
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login">
      <LoginBubbles />
      <ThemeToggle className="login-theme" />
      <img src="/img/logo-guaracamp.png" alt="Guaracamp" width={360} height={247} className="login-logo" />

      <main className="login-panel">
        <GuaranaBranch side="left" />
        <GuaranaBranch side="right" />
        <LabelEdge />
        <div className="login-body">
        <h1>Pesquisa de Mercado</h1>
        <p className="login-lead">Entre com o usuário que você recebeu.</p>

        {errorMsg && (
          <div className="notice is-danger" role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label className="form-label" htmlFor="username">Usuário</label>
            <div className="field-icon">
              <User size={20} aria-hidden="true" />
              <input
                id="username"
                type="text"
                className="input-field"
                placeholder="Ex: vendedor01"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSubmitting}
                autoCapitalize="none"
                autoComplete="username"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">Senha</label>
            <div className="field-icon has-action">
              <Lock size={20} aria-hidden="true" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="input-field"
                placeholder="Digite sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                autoComplete="current-password"
                autoCapitalize="none"
                enterKeyHint="go"
              />
              <button
                type="button"
                className="icon-action"
                onClick={() => setShowPassword((show) => !show)}
                aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <RefreshCw className="spin" size={20} />
                Entrando...
              </>
            ) : 'Entrar'}
          </button>
        </form>

        <DownloadApkButton className="btn btn-secondary btn-lg" />
        </div>
      </main>
    </div>
  );
};
