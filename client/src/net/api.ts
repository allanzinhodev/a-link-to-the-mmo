// API HTTP de login (mesma origem; o Vite/Caddy encaminham para o servidor).
export interface CharacterInfo { id: number; name: string; look: number }
export interface SessionInfo { session: string; characters: CharacterInfo[]; outfits: number[] }

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({ error: 'Servidor indisponível.' }));
  if (!r.ok) throw new Error(data.error ?? `Erro ${r.status}`);
  return data as T;
}

export const api = {
  register: (account: string, password: string) => post<{ ok: boolean }>('/api/register', { account, password }),
  login: (account: string, password: string) => post<SessionInfo>('/api/login', { account, password }),
  createCharacter: (session: string, name: string, look: number) => post<SessionInfo>('/api/characters', { session, name, look }),
  play: (session: string, characterId: number) => post<{ token: string }>('/api/play', { session, characterId }),
};
