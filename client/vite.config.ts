import { defineConfig } from 'vite';
import { sharedAssets } from './assets-plugin';

// Em dev o Vite faz proxy de /api e /ws para o servidor C++, então tudo fica na mesma origem
// (sem CORS). Em produção o Caddy faz o mesmo papel, com TLS.
const server = process.env.MMO_SERVER ?? 'http://localhost:7172';

export default defineConfig({
  plugins: [sharedAssets('..')],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': server,
      '/ws': { target: server.replace('http', 'ws'), ws: true },
    },
  },
  build: { target: 'es2022', assetsDir: 'static' },
});
