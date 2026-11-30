// Editor de mapa e gerenciador de assets. Usa o mesmo renderer WebGL2 do cliente.
import { loadCatalog, type Catalog } from '../../client/src/engine/catalog';
import { Renderer } from '../../client/src/engine/renderer';
import { SpriteBank } from '../../client/src/engine/sprites';
import { AssetManager } from './assets';
import { listDir, readJson, write } from './files';
import { MapModel, type MapFile, type Npc, type Spawn } from './model';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const TILE = 16;

type Tool = 'pincel' | 'item' | 'borracha' | 'balde' | 'spawn' | 'npc' | 'inicio' | 'mover';
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'pincel', label: 'Chão', hint: 'Pinta o chão escolhido na paleta' },
  { id: 'item', label: 'Item', hint: 'Empilha o item escolhido no tile' },
  { id: 'borracha', label: 'Borracha', hint: 'Remove o item do topo' },
  { id: 'balde', label: 'Balde', hint: 'Preenche uma área de chão igual' },
  { id: 'spawn', label: 'Respawn', hint: 'Clique numa área para editar, ou no vazio para criar' },
  { id: 'npc', label: 'NPC', hint: 'Clique num NPC para editar' },
  { id: 'inicio', label: 'Início', hint: 'Define onde os jogadores nascem' },
  { id: 'mover', label: 'Mover', hint: 'Arraste para mover a câmera (ou botão direito / dois dedos)' },
];

const model = new MapModel();
let spawns: Spawn[] = [];
let npcs: Npc[] = [];
let monsters: Record<string, { name: string; look: number }> = {};
let catalog: Catalog;
let sprites: SpriteBank;
let tool: Tool = 'pincel';
let groundId = 1;
let itemId = 100;
let zoom = 2;
let camX = 0, camY = 0;
let hover = { x: -1, y: -1 };
let selectedSpawn: Spawn | null = null;
let selectedNpc: Npc | null = null;
let spawnsDirty = false, npcsDirty = false;

const canvas = $<HTMLCanvasElement>('map-canvas');
const renderer = new Renderer(canvas);
const status = (t: string) => ($('status').textContent = t);

async function init() {
  status('Carregando…');
  const loaded = await loadCatalog();
  catalog = loaded.catalog;
  sprites = new SpriteBank(renderer, catalog, loaded.images);
  model.load(await readJson<MapFile>('server/world/map.json'));
  spawns = (await readJson<{ spawns: Spawn[] }>('server/world/spawns.json')).spawns;
  monsters = (await readJson<{ monsters: typeof monsters }>('server/world/monsters.json')).monsters;
  for (const f of (await listDir('server/world/npcs')).filter(f => f.endsWith('.json')))
    npcs.push({ file: f, data: await readJson(`server/world/npcs/${f}`) });
  camX = model.spawnPoint.x * TILE - 200;
  camY = model.spawnPoint.y * TILE - 150;
  buildToolbar();
  buildPalette(loaded.images);
  new AssetManager(catalog, loaded.images, status, () => location.reload());
  status(`${model.name}: ${model.width}×${model.height}`);
  requestAnimationFrame(frame);
}

function thumb(images: Record<string, HTMLImageElement>, r: { sheet: string; x: number; y: number; w: number; h: number; editorOnly?: boolean }, size = 32) {
  const c = document.createElement('canvas');
  c.width = r.w; c.height = r.h;
  c.style.width = `${size}px`; c.style.height = `${(size * r.h) / r.w}px`;
  const ctx = c.getContext('2d')!;
  if (r.editorOnly) { ctx.fillStyle = '#e23a3a88'; ctx.fillRect(0, 0, r.w, r.h); }
  else ctx.drawImage(images[r.sheet], r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return c;
}

function buildToolbar() {
  const box = $('tools');
  box.innerHTML = '';
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.title = t.hint;
    b.setAttribute('aria-pressed', String(t.id === tool));
    b.onclick = () => { tool = t.id; selectedSpawn = null; selectedNpc = null; buildToolbar(); inspector(); };
    box.append(b);
  }
}

function buildPalette(images: Record<string, HTMLImageElement>) {
  const make = (container: HTMLElement, entries: [string, { name: string; sheet: string; x: number; y: number; w: number; h: number; editorOnly?: boolean }][], current: () => number, pick: (id: number) => void, toolFor: Tool) => {
    container.innerHTML = '';
    for (const [id, r] of entries) {
      const b = document.createElement('button');
      b.title = `${r.name} (#${id})`;
      b.append(thumb(images, r));
      b.setAttribute('aria-pressed', String(Number(id) === current()));
      b.onclick = () => { pick(Number(id)); tool = toolFor; buildToolbar(); buildPalette(images); };
      container.append(b);
    }
  };
  make($('palette-ground'), Object.entries(catalog.tiles), () => groundId, id => (groundId = id), 'pincel');
  make($('palette-items'), Object.entries(catalog.items), () => itemId, id => (itemId = id), 'item');
}

// ---------- Inspector de respawn e NPC ----------

function field(label: string, value: string | number, onChange: (v: string) => void, type = 'text') {
  const l = document.createElement('label');
  l.textContent = label;
  const i = document.createElement('input');
  i.type = type;
  i.value = String(value);
  i.onchange = () => onChange(i.value);
  l.append(i);
  return l;
}

function inspector() {
  const box = $('inspector');
  box.innerHTML = '';
  if (selectedSpawn) {
    const s = selectedSpawn;
    const h = document.createElement('h3');
    h.textContent = 'Área de respawn';
    const sel = document.createElement('select');
    for (const [id, m] of Object.entries(monsters)) sel.add(new Option(m.name, id, false, id === s.monster));
    sel.onchange = () => { s.monster = sel.value; spawnsDirty = true; };
    const del = document.createElement('button');
    del.textContent = 'Remover área';
    del.className = 'danger';
    del.onclick = () => { spawns = spawns.filter(x => x !== s); selectedSpawn = null; spawnsDirty = true; inspector(); };
    const num = (v: string) => Math.max(1, Math.floor(Number(v) || 1));
    box.append(h, sel,
      field('Raio (tiles)', s.radius, v => { s.radius = num(v); spawnsDirty = true; }, 'number'),
      field('Quantidade', s.count, v => { s.count = num(v); spawnsDirty = true; }, 'number'),
      field('Respawn (s)', s.respawnSeconds, v => { s.respawnSeconds = num(v); spawnsDirty = true; }, 'number'),
      del);
  } else if (selectedNpc) {
    const n = selectedNpc;
    const h = document.createElement('h3');
    h.textContent = `NPC (${n.file})`;
    box.append(h,
      field('Nome', n.data.name, v => { n.data.name = v; npcsDirty = true; }),
      field('Look', n.data.look, v => { n.data.look = Number(v); npcsDirty = true; }, 'number'));
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'Clique no mapa para mover o NPC.';
    box.append(p);
  }
}

// ---------- Interação ----------

function tileAt(ev: { clientX: number; clientY: number }) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const px = ((ev.clientX - rect.left) * dpr) / renderer.scale + camX;
  const py = ((ev.clientY - rect.top) * dpr) / renderer.scale + camY;
  return { x: Math.floor(px / TILE), y: Math.floor(py / TILE) };
}

function brushTiles(x: number, y: number): [number, number][] {
  const size = Number($<HTMLSelectElement>('brush').value), r = Math.floor(size / 2);
  const out: [number, number][] = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) out.push([x + i, y + j]);
  return out;
}

function apply(x: number, y: number, first: boolean) {
  switch (tool) {
    case 'pincel': for (const [tx, ty] of brushTiles(x, y)) model.setGround(tx, ty, groundId); break;
    case 'item': for (const [tx, ty] of brushTiles(x, y)) model.addItem(tx, ty, itemId); break;
    case 'borracha': for (const [tx, ty] of brushTiles(x, y)) model.removeTop(tx, ty); break;
    case 'balde': if (first) model.fill(x, y, groundId); break;
    case 'inicio': if (first) { model.spawnPoint = { x, y }; model.dirty = true; } break;
    case 'spawn':
      if (!first) break;
      selectedSpawn = spawns.find(s => Math.hypot(s.x - x, s.y - y) <= s.radius) ?? null;
      if (!selectedSpawn) {
        selectedSpawn = { monster: Object.keys(monsters)[0], x, y, radius: 5, count: 3, respawnSeconds: 30 };
        spawns.push(selectedSpawn);
        spawnsDirty = true;
      }
      inspector();
      break;
    case 'npc':
      if (!first) break;
      if (selectedNpc && !npcs.some(n => n !== selectedNpc && n.data.x === x && n.data.y === y)) {
        const hit = npcs.find(n => n.data.x === x && n.data.y === y);
        if (hit) selectedNpc = hit; else { selectedNpc.data.x = x; selectedNpc.data.y = y; npcsDirty = true; }
      } else {
        selectedNpc = npcs.find(n => n.data.x === x && n.data.y === y) ?? null;
      }
      inspector();
      break;
  }
}

const pointers = new Map<number, { x: number; y: number }>();
let painting = false, panning = false, last = { x: 0, y: 0 };
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  last = { x: e.clientX, y: e.clientY };
  if (e.button === 1 || e.button === 2 || tool === 'mover' || pointers.size > 1) {
    panning = true;
    if (painting) { model.endStroke(); painting = false; }
    return;
  }
  painting = true;
  model.beginStroke();
  const t = tileAt(e);
  apply(t.x, t.y, true);
});
canvas.addEventListener('pointermove', e => {
  hover = tileAt(e);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const dpr = window.devicePixelRatio || 1;
  if (panning) {
    camX -= ((e.clientX - last.x) * dpr) / renderer.scale / Math.max(1, pointers.size);
    camY -= ((e.clientY - last.y) * dpr) / renderer.scale / Math.max(1, pointers.size);
  } else if (painting) apply(hover.x, hover.y, false);
  last = { x: e.clientX, y: e.clientY };
  const g = model.inside(hover.x, hover.y) ? model.ground[hover.y * model.width + hover.x] : 0;
  const stack = model.items.get(hover.y * model.width + hover.x) ?? [];
  $('cursor-info').textContent = `${hover.x}, ${hover.y} · chão ${catalog.tiles[g]?.name ?? '-'}${stack.length ? ' · ' + stack.map(i => catalog.items[i]?.name ?? i).join(', ') : ''}`;
});
const up = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  if (painting) model.endStroke();
  painting = false;
  if (pointers.size === 0) panning = false;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });

function setZoom(z: number) {
  const nz = Math.max(1, Math.min(6, z));
  const cx = camX + renderer.width / 2, cy = camY + renderer.height / 2;
  zoom = nz;
  renderer.resize(12, zoom * Math.max(1, Math.round(window.devicePixelRatio || 1)));
  camX = cx - renderer.width / 2;
  camY = cy - renderer.height / 2;
  $('zoom-level').textContent = `${zoom}×`;
}
$('zoom-in').onclick = () => setZoom(zoom + 1);
$('zoom-out').onclick = () => setZoom(zoom - 1);
$('undo').onclick = () => model.undo();
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); model.undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); void save(); }
});
window.addEventListener('beforeunload', e => { if (model.dirty || spawnsDirty || npcsDirty) e.preventDefault(); });

async function save() {
  try {
    status('Salvando…');
    await write('server/world/map.json', { text: model.serialize() });
    await write('server/world/spawns.json', { text: JSON.stringify({ version: 1, spawns }, null, 2) + '\n' });
    for (const n of npcs) await write(`server/world/npcs/${n.file}`, { text: JSON.stringify(n.data, null, 2) + '\n' });
    model.dirty = spawnsDirty = npcsDirty = false;
    status(`Salvo às ${new Date().toLocaleTimeString()}. Reinicie o servidor para aplicar.`);
  } catch (err) { status('Erro ao salvar: ' + (err as Error).message); }
}
$('save').onclick = () => void save();

for (const b of document.querySelectorAll<HTMLButtonElement>('header nav button')) {
  b.onclick = () => {
    document.querySelectorAll('header nav button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('tab-map').hidden = b.dataset.tab !== 'map';
    $('tab-assets').hidden = b.dataset.tab !== 'assets';
  };
}

// ---------- Desenho ----------

function frame(now: number) {
  requestAnimationFrame(frame);
  if ($('tab-map').hidden) return;
  if (renderer.scale !== zoom * Math.max(1, Math.round(window.devicePixelRatio || 1)) || canvas.width !== Math.floor(canvas.clientWidth * (window.devicePixelRatio || 1))) setZoom(zoom);
  renderer.resize(12, renderer.scale);
  renderer.begin([0.08, 0.07, 0.1]);
  const x0 = Math.max(0, Math.floor(camX / TILE)), y0 = Math.max(0, Math.floor(camY / TILE));
  const x1 = Math.min(model.width - 1, Math.ceil((camX + renderer.width) / TILE)), y1 = Math.min(model.height - 1, Math.ceil((camY + renderer.height) / TILE));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sprites.tile(model.ground[y * model.width + x], x * TILE - camX, y * TILE - camY);
  // Itens grandes são ancorados embaixo: varre uma margem extra para não sumirem na borda.
  for (let y = Math.max(0, y0 - 1); y <= Math.min(model.height - 1, y1 + 5); y++)
    for (let x = Math.max(0, x0 - 2); x <= Math.min(model.width - 1, x1 + 2); x++) {
      const stack = model.items.get(y * model.width + x);
      if (stack) for (const id of stack) sprites.item(id, x * TILE - camX, y * TILE - camY);
    }
  // Marcadores de bloqueio (invisíveis no jogo) por cima de tudo.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const stack = model.items.get(y * model.width + x);
    if (stack) for (const id of stack) if (catalog.items[id]?.editorOnly) sprites.item(id, x * TILE - camX, y * TILE - camY, 1, true);
  }
  for (const n of npcs) sprites.creature(n.data.look, 0, 'idle', now, n.data.x * TILE + 8 - camX, n.data.y * TILE + 12 - camY,
    { tint: n === selectedNpc ? [1, 0.85, 0.3] : undefined });

  // Áreas de respawn (quadrado do raio) com o monstro no centro.
  for (const s of spawns) {
    const sel = s === selectedSpawn;
    const color: [number, number, number] = sel ? [1, 0.8, 0.2] : [0.9, 0.3, 0.3];
    const bx = (s.x - s.radius) * TILE - camX, by = (s.y - s.radius) * TILE - camY, size = (s.radius * 2 + 1) * TILE;
    renderer.rect(bx, by, size, size, color, sel ? 0.18 : 0.1);
    renderer.rect(bx, by, size, 1, color, 0.8); renderer.rect(bx, by + size - 1, size, 1, color, 0.8);
    renderer.rect(bx, by, 1, size, color, 0.8); renderer.rect(bx + size - 1, by, 1, size, color, 0.8);
    const look = monsters[s.monster]?.look;
    if (look) sprites.creature(look, 0, 'idle', now, s.x * TILE + 8 - camX, s.y * TILE + 12 - camY);
  }
  // Ponto de início.
  renderer.rect(model.spawnPoint.x * TILE - camX + 2, model.spawnPoint.y * TILE - camY + 2, 12, 12, [0.3, 0.9, 1], 0.6);
  // Cursor.
  if (model.inside(hover.x, hover.y)) {
    for (const [tx, ty] of (tool === 'pincel' || tool === 'item' || tool === 'borracha') ? brushTiles(hover.x, hover.y) : [[hover.x, hover.y] as [number, number]])
      renderer.rect(tx * TILE - camX, ty * TILE - camY, TILE, TILE, [1, 1, 1], 0.25);
  }
  renderer.end();
}

init().catch(err => status('Erro: ' + (err as Error).message));
