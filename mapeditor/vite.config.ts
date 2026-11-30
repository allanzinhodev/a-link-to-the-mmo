import { defineConfig } from 'vite';
import { sharedAssets } from '../client/assets-plugin';
import { editorApi } from './editor-api';

// O editor roda só na máquina do desenvolvedor: escuta em localhost e grava direto
// em server/world, server/items e assets.
export default defineConfig({
  plugins: [sharedAssets('..'), editorApi('..')],
  server: { host: '127.0.0.1', port: 5174, fs: { allow: ['..'] } },
});
