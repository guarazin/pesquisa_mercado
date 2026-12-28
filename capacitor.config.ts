import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.guaracamp.pesquisa',
  appName: 'Guaracamp Pesquisa',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
