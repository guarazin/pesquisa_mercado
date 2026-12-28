import React from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';

const APK_URL = '/download/Guaracamp-Pesquisa.apk';

type CapacitorWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean } };

const isNativeApp = () => Boolean((window as CapacitorWindow).Capacitor?.isNativePlatform?.());

export const DownloadApkButton: React.FC<{ className?: string }> = ({ className = 'menu-item' }) => {
  // Quem já está dentro do aplicativo não precisa baixar de novo.
  if (isNativeApp()) return null;

  const handleClick = () => {
    toast('Baixando o aplicativo', {
      description: 'Quando terminar, abra o arquivo e toque em Instalar. Se o Android pedir, permita instalar por este navegador.',
      duration: 9000,
    });
  };

  return (
    <a href={APK_URL} download="Guaracamp-Pesquisa.apk" onClick={handleClick} className={className}>
      <Download size={20} aria-hidden="true" />
      <span>Baixar app para Android</span>
    </a>
  );
};
