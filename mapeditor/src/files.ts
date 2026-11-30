// Acesso aos arquivos do projeto pela API local do editor.
export async function readText(file: string): Promise<string> {
  const r = await fetch('/editor-api/read?file=' + encodeURIComponent(file), { cache: 'no-store' });
  if (!r.ok) throw new Error('não consegui ler ' + file);
  return r.text();
}
export async function readJson<T>(file: string): Promise<T> { return JSON.parse(await readText(file)); }
export async function listDir(dir: string): Promise<string[]> {
  return (await fetch('/editor-api/list?dir=' + encodeURIComponent(dir))).json();
}
export async function write(file: string, content: { text?: string; base64?: string }) {
  const r = await fetch('/editor-api/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file, ...content }) });
  if (!r.ok) throw new Error(await r.text());
}
