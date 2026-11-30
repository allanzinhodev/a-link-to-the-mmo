// API local do editor (só no servidor de desenvolvimento do Vite, só em localhost).
// Lê e grava os arquivos do mundo e dos assets, sempre dentro de uma lista fixa de pastas.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, normalize, resolve } from 'node:path';
import type { Plugin } from 'vite';

const ALLOWED = ['server/world/', 'server/items/', 'assets/'];
const MAX_BODY = 20 * 1024 * 1024;

export function editorApi(root: string): Plugin {
  const base = resolve(root);
  const safe = (rel: string) => {
    const path = normalize(resolve(base, rel));
    const relNorm = path.slice(base.length + 1).replaceAll('\\', '/');
    if (!path.startsWith(base) || !ALLOWED.some(a => relNorm.startsWith(a))) throw new Error('caminho não permitido: ' + rel);
    return path;
  };
  return {
    name: 'editor-api',
    configureServer(server) {
      server.middlewares.use('/editor-api', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const remote = req.socket.remoteAddress ?? '';
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) { res.statusCode = 403; return res.end('só localhost'); }
        try {
          if (req.method === 'GET' && url.pathname === '/read') {
            const p = safe(url.searchParams.get('file') ?? '');
            if (!existsSync(p)) { res.statusCode = 404; return res.end(); }
            return res.end(readFileSync(p));
          }
          if (req.method === 'GET' && url.pathname === '/list') {
            const p = safe(url.searchParams.get('dir') ?? '');
            return res.end(JSON.stringify(existsSync(p) ? readdirSync(p) : []));
          }
          if (req.method === 'POST' && url.pathname === '/write') {
            const chunks: Buffer[] = [];
            let size = 0;
            req.on('data', (c: Buffer) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
            req.on('end', () => {
              try {
                if (size > MAX_BODY) throw new Error('arquivo grande demais');
                const { file, text, base64 } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                const p = safe(file);
                mkdirSync(dirname(p), { recursive: true });
                writeFileSync(p, base64 ? Buffer.from(base64, 'base64') : text);
                res.end('{"ok":true}');
              } catch (e) { res.statusCode = 400; res.end(String(e)); }
            });
            return;
          }
          res.statusCode = 404;
          res.end();
        } catch (e) { res.statusCode = 400; res.end(String(e)); }
      });
    },
  };
}
