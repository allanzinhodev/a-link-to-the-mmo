// Serve a pasta /assets da raiz em /assets (dev) e copia para o build.
import { cpSync, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import type { Plugin } from 'vite';

const TYPES: Record<string, string> = { '.png': 'image/png', '.json': 'application/json' };

export function sharedAssets(root: string): Plugin {
  const dir = resolve(root, 'assets');
  let outDir = 'dist';
  return {
    name: 'shared-assets',
    configResolved(c) { outDir = c.build.outDir; },
    configureServer(server) {
      server.middlewares.use('/assets', (req, res, next) => {
        const path = normalize(join(dir, decodeURIComponent((req.url ?? '/').split('?')[0])));
        if (!path.startsWith(dir) || !existsSync(path) || !statSync(path).isFile()) return next();
        res.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream');
        res.setHeader('cache-control', 'no-cache');
        res.end(readFileSync(path));
      });
    },
    closeBundle() { cpSync(dir, join(outDir, 'assets'), { recursive: true }); },
  };
}
