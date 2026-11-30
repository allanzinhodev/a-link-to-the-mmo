// Teste de fumaça do servidor: cadastra, entra, cria personagem, conecta no WebSocket,
// anda, ataca e confere as mensagens. Uso: node tools/smoke-test.mjs [http://localhost:7172]
const BASE = process.argv[2] ?? 'http://localhost:7172';
const fail = (m) => { console.error('FALHOU:', m); process.exit(1); };

async function api(path, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}

const account = 'teste_' + Math.floor(Math.random() * 1e6);
const password = 'senha-secreta-123';
let r = await api('/api/register', { account, password });
if (r.status !== 201) fail('register ' + JSON.stringify(r));
r = await api('/api/login', { account, password: 'errada-errada' });
if (r.status !== 401) fail('senha errada deveria dar 401');
r = await api('/api/login', { account, password });
if (r.status !== 200) fail('login ' + JSON.stringify(r));
const session = r.body.session;
r = await api('/api/characters', { session, name: 'Heroi ' + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + 'x' + Math.floor(Math.random() * 1000).toString(36).replace(/[0-9]/g, 'q'), look: 2 });
if (r.status !== 201) fail('characters ' + JSON.stringify(r));
const character = r.body.characters[0];
r = await api('/api/play', { session, characterId: character.id });
if (r.status !== 200) fail('play ' + JSON.stringify(r));
const token = r.body.token;

const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
ws.binaryType = 'arraybuffer';
let seq = 1;
const send = (op, write) => {
  const buf = new ArrayBuffer(256); const dv = new DataView(buf); let o = 0;
  dv.setUint32(o, seq++, true); o += 4; dv.setUint8(o++, op);
  o = write ? write(dv, o) : o;
  ws.send(buf.slice(0, o));
};
const counts = {};
let me = 0, myPos = null, firstPos = null, damage = 0;
ws.onopen = () => send(0x01, (dv, o) => {
  dv.setUint16(o, 1, true); o += 2;
  const t = new TextEncoder().encode(token); dv.setUint16(o, t.length, true); o += 2;
  new Uint8Array(dv.buffer, o, t.length).set(t); o += t.length;
  dv.setUint32(o, character.id, true); return o + 4;
});
ws.onmessage = (ev) => {
  const dv = new DataView(ev.data); const op = dv.getUint8(0);
  counts[op] = (counts[op] ?? 0) + 1;
  if (op === 0x81) me = dv.getUint32(1, true);
  if (op === 0x86) {
    const n = dv.getUint16(9, true);
    for (let i = 0, o = 11; i < n; i++, o += 16) if (dv.getUint32(o, true) === me) {
      myPos = [dv.getInt32(o + 4, true), dv.getInt32(o + 8, true)];
      firstPos ??= myPos;
    }
  }
  if (op === 0x87) damage++;
  if (op === 0x8f) fail('kick: ' + new TextDecoder().decode(new Uint8Array(ev.data, 3)));
};
let inputSeq = 1;
const timer = setInterval(() => send(0x10, (dv, o) => { dv.setUint32(o, inputSeq++, true); dv.setInt8(o + 4, 0); dv.setInt8(o + 5, 1); dv.setUint8(o + 6, inputSeq % 10 === 0 ? 1 : 0); return o + 7; }), 50);
setTimeout(() => {
  clearInterval(timer);
  ws.close();
  console.log('mensagens por opcode:', Object.fromEntries(Object.entries(counts).map(([k, v]) => ['0x' + Number(k).toString(16), v])));
  if (!counts[0x81]) fail('sem Welcome');
  if (!counts[0x83]) fail('sem Chunk');
  if (!counts[0x86]) fail('sem Snapshot');
  if (!myPos || myPos[1] <= firstPos[1]) fail('o personagem não andou para o sul');
  console.log(`andou de y=${firstPos[1] / 16}px para y=${myPos[1] / 16}px; eventos de dano: ${damage}`);
  console.log('OK');
  process.exit(0);
}, 2000);
