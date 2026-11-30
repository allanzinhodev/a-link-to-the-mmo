// Gera o mapa placeholder original (256x256, um andar só), o respawn e os NPCs em /server/world.
// Uso: node tools/gen-map.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './lib/png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORLD = join(ROOT, 'server/world');
mkdirSync(join(WORLD, 'npcs'), { recursive: true });

const W = 256, H = 256;
const G = { grass: 1, flowers: 2, dirt: 3, sand: 4, water: 5, stone: 6, caveFloor: 7, caveWall: 8, wood: 9 };
const I = { tree: 100, bush: 101, rock: 102, fence: 103, wall: 104, roof: 105, door: 106, sign: 107, chest: 108, fountain: 109, caveEntrance: 110, house: 111, blocker: 112 };

const r = rng(20261130);
const ground = new Array(W * H).fill(G.grass);
const items = new Map(); // "x,y" -> [ids]
const setG = (x, y, g) => { if (x >= 0 && y >= 0 && x < W && y < H) ground[y * W + x] = g; };
const getG = (x, y) => ground[y * W + x];
const put = (x, y, id) => { const k = `${x},${y}`; items.set(k, [...(items.get(k) ?? []), id]); };
const clear = (x, y) => items.delete(`${x},${y}`);
const fill = (x0, y0, w, h, g) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setG(x, y, g); };

// Flores espalhadas pelos campos.
for (let i = 0; i < W * H * 0.06; i++) setG((r() * W) | 0, (r() * H) | 0, G.flowers);

// Lago a leste, com areia na margem.
const lake = { x: 200, y: 110, rx: 30, ry: 22 };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = ((x - lake.x) / lake.rx) ** 2 + ((y - lake.y) / lake.ry) ** 2 + (r() - 0.5) * 0.08;
  if (d < 1) setG(x, y, G.water);
  else if (d < 1.25) setG(x, y, G.sand);
}

// Floresta a noroeste (árvores densas com clareiras).
for (let y = 6; y < 95; y++) for (let x = 6; x < 100; x++) {
  const edge = Math.min(x - 6, y - 6, 100 - x, 95 - y);
  const density = edge < 6 ? 0.15 + edge * 0.04 : 0.35;
  if (r() < density) put(x, y, r() < 0.8 ? I.tree : I.bush);
}

// Caverna a sudeste: bloco de parede com corredores escavados.
const cave = { x: 150, y: 170, w: 90, h: 76 };
fill(cave.x, cave.y, cave.w, cave.h, G.caveWall);
let cx = cave.x + 10, cy = cave.y + 2;
for (let i = 0; i < 2600; i++) {
  fill(cx - 1, cy - 1, 3, 3, G.caveFloor);
  const dir = (r() * 4) | 0;
  cx = Math.max(cave.x + 2, Math.min(cave.x + cave.w - 3, cx + [1, -1, 0, 0][dir] * 2));
  cy = Math.max(cave.y + 2, Math.min(cave.y + cave.h - 3, cy + [0, 0, 1, -1][dir] * 2));
}
// Salões.
for (const [hx, hy] of [[cave.x + 20, cave.y + 20], [cave.x + 60, cave.y + 30], [cave.x + 45, cave.y + 60]]) fill(hx - 6, hy - 5, 12, 10, G.caveFloor);
// Entrada no topo da caverna.
fill(cave.x + 8, cave.y, 5, 4, G.caveFloor);
put(cave.x + 10, cave.y - 1, I.sign);
for (let i = 0; i < 40; i++) {
  const x = cave.x + ((r() * cave.w) | 0), y = cave.y + ((r() * cave.h) | 0);
  if (getG(x, y) === G.caveFloor) put(x, y, I.rock);
}
put(cave.x + 45, cave.y + 60, I.chest);

// Vila no centro: praça de pedra, casas, poço, cercas.
const village = { x: 104, y: 104, w: 48, h: 40 };
for (let y = village.y; y < village.y + village.h; y++) for (let x = village.x; x < village.x + village.w; x++) clear(x, y);
fill(village.x + 16, village.y + 14, 16, 12, G.stone);

// Casa 5x5: o desenho inteiro fica no tile de baixo à esquerda e os outros tiles são bloqueio.
function house(x, y) {
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) clear(x + i, y + j);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) put(x + i, y + j, i === 0 && j === 4 ? I.house : I.blocker);
  fill(x + 2, y + 5, 1, 3, G.dirt);
}
put(village.x + 22, village.y + 27, I.sign);

// Cerca em volta da vila, com aberturas nos quatro lados.
for (let x = village.x; x < village.x + village.w; x++) {
  if (Math.abs(x - (village.x + village.w / 2)) > 2) { put(x, village.y, I.fence); put(x, village.y + village.h - 1, I.fence); }
}
for (let y = village.y; y < village.y + village.h; y++) {
  if (Math.abs(y - (village.y + village.h / 2)) > 2) { put(village.x, y, I.fence); put(village.x + village.w - 1, y, I.fence); }
}

// Caminhos de terra saindo da vila.
const midX = village.x + village.w / 2, midY = village.y + village.h / 2;
function path(x0, y0, x1, y1) {
  let x = x0, y = y0;
  while (x !== x1 || y !== y1) {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const g = getG(x + i, y + j);
      if (g === G.grass || g === G.flowers) setG(x + i, y + j, G.dirt);
      if (g !== G.caveWall) clear(x + i, y + j);
    }
    if (x !== x1 && (y === y1 || r() < 0.5)) x += Math.sign(x1 - x); else y += Math.sign(y1 - y);
  }
}
path(midX, midY, 60, 50);                 // floresta
path(midX, midY, lake.x - lake.rx - 3, lake.y);  // lago
path(midX, midY, cave.x + 10, cave.y - 2); // caverna
path(midX, midY, 40, 220);                 // campos do sul
path(midX, midY, midX, 10);                // norte

// Casas e fonte depois dos caminhos, para nenhum caminho apagar parte delas.
// Fonte 3x3: o desenho fica no tile de baixo do meio e o resto é bloqueio.
for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { clear(village.x + 23 + i, village.y + 18 + j); put(village.x + 23 + i, village.y + 18 + j, i === 1 && j === 2 ? I.fountain : I.blocker); }
house(village.x + 4, village.y + 3);
house(village.x + 14, village.y + 3);
house(village.x + 34, village.y + 3);
house(village.x + 4, village.y + 27);
house(village.x + 36, village.y + 27);

// Pedras e arbustos soltos nos campos.
for (let i = 0; i < 500; i++) {
  const x = (r() * W) | 0, y = (r() * H) | 0;
  const g = getG(x, y);
  const inVillage = x >= village.x - 2 && x < village.x + village.w + 2 && y >= village.y - 2 && y < village.y + village.h + 2;
  if (!inVillage && (g === G.grass || g === G.flowers) && !items.has(`${x},${y}`)) put(x, y, r() < 0.5 ? I.rock : I.bush);
}

// Borda do mundo: duas fileiras de árvores.
for (let x = 0; x < W; x++) for (const y of [0, 1, H - 2, H - 1]) { clear(x, y); put(x, y, I.tree); }
for (let y = 0; y < H; y++) for (const x of [0, 1, W - 2, W - 1]) { clear(x, y); put(x, y, I.tree); }

const spawnPoint = { x: midX, y: midY + 2 };
const map = {
  version: 1,
  name: 'Vale do Começo',
  width: W,
  height: H,
  spawnPoint,
  // Chão em linhas (uma string por linha, ids separados por vírgula) para diffs legíveis no git.
  ground: Array.from({ length: H }, (_, y) => ground.slice(y * W, y * W + W).join(',')),
  items: [...items.entries()].map(([k, ids]) => { const [x, y] = k.split(',').map(Number); return [x, y, ...ids]; })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]),
};
writeFileSync(join(WORLD, 'map.json'), JSON.stringify({ ...map, ground: undefined, items: undefined }, null, 2).replace(/\n}$/, ',\n') +
  '  "ground": [\n' + map.ground.map(l => `    "${l}"`).join(',\n') + '\n  ],\n' +
  '  "items": [\n' + map.items.map(i => `    [${i.join(',')}]`).join(',\n') + '\n  ]\n}\n');

const spawns = {
  version: 1,
  spawns: [
    { monster: 'gosma', x: 140, y: 175, radius: 10, count: 6, respawnSeconds: 20 },
    { monster: 'gosma', x: 60, y: 160, radius: 12, count: 6, respawnSeconds: 20 },
    { monster: 'gosma', x: 128, y: 60, radius: 10, count: 5, respawnSeconds: 20 },
    { monster: 'tronco', x: 50, y: 55, radius: 14, count: 6, respawnSeconds: 40 },
    { monster: 'espinhudo', x: 40, y: 215, radius: 10, count: 4, respawnSeconds: 40 },
    { monster: 'morcego', x: cave.x + 20, y: cave.y + 20, radius: 6, count: 4, respawnSeconds: 30 },
    { monster: 'morcego', x: cave.x + 60, y: cave.y + 30, radius: 6, count: 4, respawnSeconds: 30 },
    { monster: 'espinhudo', x: cave.x + 45, y: cave.y + 58, radius: 5, count: 3, respawnSeconds: 60 },
  ],
};
writeFileSync(join(WORLD, 'spawns.json'), JSON.stringify(spawns, null, 2) + '\n');

writeFileSync(join(WORLD, 'npcs/anciao.json'), JSON.stringify({
  name: 'Ancião Bento', look: 300, x: village.x + 20, y: village.y + 17, walkRadius: 2, script: 'anciao.lua',
  greeting: 'Bem-vindo ao Vale do Começo! As gosmas andam inquietas nos campos.',
  topics: { caverna: 'A caverna fica a sudeste. Leve coragem e não vá sozinho.', missao: 'Traga-me notícias da floresta do noroeste.' },
}, null, 2) + '\n');
writeFileSync(join(WORLD, 'npcs/mercadora.json'), JSON.stringify({
  name: 'Mercadora Lia', look: 301, x: village.x + 29, y: village.y + 22, walkRadius: 1, script: 'mercadora.lua',
  greeting: 'Olá, viajante! Minha loja abre em breve.',
  topics: { loja: 'Ainda estou arrumando as prateleiras. Volte mais tarde!' },
}, null, 2) + '\n');

console.log(`mapa ${W}x${H} gerado com ${map.items.length} tiles com itens; spawn em ${spawnPoint.x},${spawnPoint.y}`);
