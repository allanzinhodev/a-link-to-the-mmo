// Gera os sprites placeholder originais e o catálogo em /assets.
// Uso: node tools/gen-assets.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Image, rng } from './lib/png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
mkdirSync(join(OUT, 'sprites'), { recursive: true });

const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
const OUTLINE = hex('#1b1724');

// ---------- Tiles de chão (16x16) ----------
const TILES = [
  { id: 1, name: 'Grama', base: '#5aa04a', speck: '#4a8a3e', speck2: '#74b85c' },
  { id: 2, name: 'Grama florida', base: '#5aa04a', speck: '#4a8a3e', flowers: ['#f2e27a', '#e8789a', '#f4f4f4'] },
  { id: 3, name: 'Terra', base: '#b08a56', speck: '#9a764a', speck2: '#c49e68' },
  { id: 4, name: 'Areia', base: '#e2cf8e', speck: '#d0bb78', speck2: '#efe0a8' },
  { id: 5, name: 'Água', base: '#3f7fc4', speck: '#5a9ad8', waves: true, solid: true },
  { id: 6, name: 'Piso de pedra', base: '#9a9aa4', bricks: '#7c7c88' },
  { id: 7, name: 'Chão de caverna', base: '#5c5248', speck: '#4c443c', speck2: '#6c6256' },
  { id: 8, name: 'Parede de caverna', base: '#3a3230', rocky: '#2a2422', solid: true },
  { id: 9, name: 'Piso de madeira', base: '#a2703e', planks: '#7e5630' },
];

function drawTile(img, ox, t) {
  const r = rng(t.id * 977);
  img.rect(ox, 0, 16, 16, hex(t.base));
  if (t.speck) for (let i = 0; i < 14; i++) img.set(ox + r() * 16, r() * 16, hex(t.speck));
  if (t.speck2) for (let i = 0; i < 8; i++) img.set(ox + r() * 16, r() * 16, hex(t.speck2));
  if (t.flowers) for (let i = 0; i < 4; i++) {
    const x = ox + 2 + ((r() * 12) | 0), y = 2 + ((r() * 12) | 0), c = hex(t.flowers[i % t.flowers.length]);
    img.set(x, y, c); img.set(x + 1, y, c); img.set(x, y + 1, c); img.set(x + 1, y + 1, hex('#f8d040'));
  }
  if (t.waves) for (let y = 3; y < 16; y += 6) for (let x = 0; x < 16; x++) {
    if ((x + y) % 8 < 3) img.set(ox + x, y + ((x % 8) < 1 ? 1 : 0), hex(t.speck));
  }
  if (t.bricks) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const row = (y / 4) | 0;
    if (y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7) img.set(ox + x, y, hex(t.bricks));
  }
  if (t.planks) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (y % 4 === 3 || (x === ((y / 4 | 0) * 5) % 16)) img.set(ox + x, y, hex(t.planks));
  }
  if (t.rocky) for (let i = 0; i < 6; i++) {
    const x = ox + ((r() * 13) | 0), y = (r() * 13) | 0;
    img.rect(x, y, 3, 2, hex(t.rocky));
  }
}

const tilesImg = new Image(TILES.length * 16, 16);
TILES.forEach((t, i) => drawTile(tilesImg, i * 16, t));
writeFileSync(join(OUT, 'sprites/tiles.png'), tilesImg.toPNG());

// ---------- Itens do mapa (16x16) ----------
const ITEMS = [
  { id: 100, name: 'Árvore', blocking: true, draw: (img, o) => {
    img.rect(o + 6, 10, 4, 6, hex('#6a4426'));
    for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5, dy = y - 5.5;
      if (dx * dx + dy * dy < 40) img.set(o + x, y, (x + y) % 5 === 0 ? hex('#2e6a32') : hex('#3c8040'));
    }
  } },
  { id: 101, name: 'Arbusto', blocking: true, draw: (img, o) => {
    for (let y = 4; y < 16; y++) for (let x = 1; x < 15; x++) {
      const dx = x - 7.5, dy = y - 10;
      if (dx * dx / 1.4 + dy * dy < 30) img.set(o + x, y, (x * y) % 7 === 0 ? hex('#4e9a3c') : hex('#367a2c'));
    }
  } },
  { id: 102, name: 'Pedra', blocking: true, draw: (img, o) => {
    for (let y = 5; y < 15; y++) for (let x = 2; x < 14; x++) {
      const dx = x - 8, dy = y - 10;
      if (dx * dx / 1.5 + dy * dy < 22) img.set(o + x, y, dy < -1 ? hex('#b4b0aa') : hex('#8c8882'));
    }
  } },
  { id: 103, name: 'Cerca', blocking: true, draw: (img, o) => {
    img.rect(o + 1, 4, 2, 12, hex('#8a5c32')); img.rect(o + 13, 4, 2, 12, hex('#8a5c32'));
    img.rect(o, 7, 16, 2, hex('#a2703e')); img.rect(o, 12, 16, 2, hex('#a2703e'));
  } },
  { id: 104, name: 'Parede de casa', blocking: true, draw: (img, o) => {
    img.rect(o, 0, 16, 16, hex('#d8c4a0'));
    for (let y = 0; y < 16; y += 4) img.rect(o, y, 16, 1, hex('#b8a080'));
  } },
  { id: 105, name: 'Telhado', blocking: true, draw: (img, o) => {
    img.rect(o, 0, 16, 16, hex('#a8423a'));
    for (let y = 1; y < 16; y += 3) for (let x = (y % 2) * 2; x < 16; x += 4) img.rect(o + x, y, 2, 1, hex('#842e28'));
  } },
  { id: 106, name: 'Porta', blocking: false, draw: (img, o) => {
    img.rect(o, 0, 16, 16, hex('#d8c4a0'));
    img.rect(o + 3, 2, 10, 14, hex('#6a4426')); img.set(o + 10, 9, hex('#f2d050'));
  } },
  { id: 107, name: 'Placa', blocking: true, draw: (img, o) => {
    img.rect(o + 7, 9, 2, 7, hex('#6a4426')); img.rect(o + 2, 3, 12, 7, hex('#b08a56'));
    img.rect(o + 4, 5, 8, 1, hex('#6a4426')); img.rect(o + 4, 7, 6, 1, hex('#6a4426'));
  } },
  { id: 108, name: 'Baú', blocking: true, draw: (img, o) => {
    img.rect(o + 2, 6, 12, 9, hex('#8a5c32')); img.rect(o + 2, 9, 12, 1, hex('#5a3a1e'));
    img.rect(o + 7, 9, 2, 3, hex('#f2d050'));
  } },
  { id: 109, name: 'Poço', blocking: true, draw: (img, o) => {
    for (let y = 4; y < 16; y++) for (let x = 1; x < 15; x++) {
      const dx = x - 7.5, dy = y - 10;
      if (dx * dx + dy * dy < 36) img.set(o + x, y, dx * dx + dy * dy < 14 ? hex('#26507e') : hex('#8c8882'));
    }
  } },
  { id: 110, name: 'Entrada de caverna', blocking: false, draw: (img, o) => {
    img.rect(o, 0, 16, 16, hex('#3a3230'));
    for (let y = 3; y < 16; y++) for (let x = 2; x < 14; x++) if ((x - 8) ** 2 / 36 + (y - 16) ** 2 / 169 < 1) img.set(o + x, y, hex('#0e0c0c'));
  } },
];
const itemsImg = new Image(ITEMS.length * 16, 16);
ITEMS.forEach((it, i) => it.draw(itemsImg, i * 16));
writeFileSync(join(OUT, 'sprites/items.png'), itemsImg.toPNG());

// ---------- Criaturas: outfits, monstros e NPCs (frames 16x24) ----------
// Cada criatura ocupa um bloco de 4 colunas (parado, passo A, passo B, ataque)
// por 4 linhas (sul, oeste, norte, leste) = 64x96 px.
const FW = 16, FH = 24;

function humanoid(o) {
  return (img, bx, by, dir, frame) => {
    const step = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    const atk = frame === 3;
    const skin = hex(o.skin ?? '#f0c8a0');
    // pernas
    const legY = 18;
    const lx = 5 + (dir === 1 || dir === 3 ? step : 0);
    img.rect(bx + lx, by + legY + (step > 0 ? -1 : 0), 2, 5, hex(o.pants));
    img.rect(bx + 9 - (dir === 1 || dir === 3 ? step : 0), by + legY + (step < 0 ? -1 : 0), 2, 5, hex(o.pants));
    img.rect(bx + lx, by + 23, 2, 1, OUTLINE); img.rect(bx + 9, by + 23, 2, 1, OUTLINE);
    // corpo
    img.rect(bx + 4, by + 11, 8, 8, hex(o.body));
    if (o.belt) img.rect(bx + 4, by + 16, 8, 1, hex(o.belt));
    if (o.robe) img.rect(bx + 3, by + 15, 10, 6, hex(o.body));
    // braços
    const armOff = atk ? (dir === 3 ? 3 : dir === 1 ? -3 : 0) : 0;
    img.rect(bx + 2 + Math.min(armOff, 0), by + 12, 2, 5, hex(o.body));
    img.rect(bx + 12 + Math.max(armOff, 0), by + 12, 2, 5, hex(o.body));
    // cabeça
    img.rect(bx + 4, by + 3, 8, 8, skin);
    img.rect(bx + 4, by + 2, 8, 3, hex(o.hair));
    if (dir === 2) img.rect(bx + 4, by + 3, 8, 7, hex(o.hair));
    if (dir === 1) img.rect(bx + 9, by + 3, 3, 6, hex(o.hair));
    if (dir === 3) img.rect(bx + 4, by + 3, 3, 6, hex(o.hair));
    // olhos
    if (dir === 0) { img.set(bx + 6, by + 7, OUTLINE); img.set(bx + 9, by + 7, OUTLINE); }
    if (dir === 1) img.set(bx + 5, by + 7, OUTLINE);
    if (dir === 3) img.set(bx + 10, by + 7, OUTLINE);
    // chapéu ou elmo
    if (o.hat === 'pointy') { img.rect(bx + 3, by + 2, 10, 2, hex(o.hatColor)); img.rect(bx + 5, by, 6, 2, hex(o.hatColor)); img.rect(bx + 7, by - 1 < 0 ? 0 : by, 2, 1, hex(o.hatColor)); }
    if (o.hat === 'helm') { img.rect(bx + 3, by + 1, 10, 4, hex(o.hatColor)); img.rect(bx + 7, by, 2, 1, hex('#c83c3c')); }
    if (o.hat === 'band') img.rect(bx + 4, by + 4, 8, 1, hex(o.hatColor));
    // arma no ataque
    if (atk) {
      const blade = hex('#e8eef4');
      if (dir === 0) img.rect(bx + 12, by + 17, 2, 7, blade);
      if (dir === 2) img.rect(bx + 2, by + 0, 2, 8, blade);
      if (dir === 1) img.rect(bx + 0, by + 13, 4, 2, blade);
      if (dir === 3) img.rect(bx + 12, by + 13, 4, 2, blade);
    }
  };
}

function blob(o) {
  return (img, bx, by, dir, frame) => {
    const squash = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    const h = 9 - squash, w = 12 + squash;
    const top = 24 - h - 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x - w / 2 + 0.5) / (w / 2), dy = (y - h + 0.5) / h;
      if (dx * dx + dy * dy < 1) img.set(bx + 8 - w / 2 + x, by + top + y, y < 2 ? hex(o.light) : hex(o.body));
    }
    if (dir !== 2) {
      const ex = dir === 1 ? -2 : dir === 3 ? 2 : 0;
      img.set(bx + 6 + ex, by + top + 4, OUTLINE); img.set(bx + 9 + ex, by + top + 4, OUTLINE);
    }
    if (frame === 3) img.rect(bx + 6, by + top + 6, 4, 1, OUTLINE);
  };
}

function bat(o) {
  return (img, bx, by, dir, frame) => {
    const up = frame === 1 || frame === 3;
    const cy = 12 + (frame === 2 ? 1 : 0);
    img.rect(bx + 6, by + cy, 4, 4, hex(o.body));
    for (let i = 0; i < 5; i++) {
      const wy = up ? cy - i / 2 : cy + i / 2;
      img.rect(bx + 5 - i, by + wy, 1, 2, hex(o.wing));
      img.rect(bx + 10 + i, by + wy, 1, 2, hex(o.wing));
    }
    if (dir !== 2) { img.set(bx + 7, by + cy + 1, hex('#f84848')); img.set(bx + 8, by + cy + 1, hex('#f84848')); }
  };
}

function spiky(o) {
  return (img, bx, by, dir, frame) => {
    const step = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    for (let y = 0; y < 12; y++) for (let x = 0; x < 14; x++) {
      const dx = x - 6.5, dy = y - 6;
      if (dx * dx + dy * dy < 36) img.set(bx + 1 + x, by + 10 + y, hex(o.body));
    }
    for (let i = 0; i < 5; i++) img.rect(bx + 2 + i * 3, by + 8 - (i % 2) * 2, 1, 4, hex(o.spikes));
    img.rect(bx + 4 + step, by + 22, 3, 2, OUTLINE); img.rect(bx + 9 - step, by + 22, 3, 2, OUTLINE);
    if (dir !== 2) {
      const ex = dir === 1 ? -2 : dir === 3 ? 2 : 0;
      img.rect(bx + 5 + ex, by + 14, 2, 2, hex('#f4f4f4')); img.rect(bx + 9 + ex, by + 14, 2, 2, hex('#f4f4f4'));
      img.set(bx + 6 + ex, by + 15, OUTLINE); img.set(bx + 10 + ex, by + 15, OUTLINE);
    }
    if (frame === 3) img.rect(bx + 5, by + 18, 6, 2, hex('#7a1e1e'));
  };
}

const CREATURES = [
  { id: 1, name: 'Viajante', kind: 'outfit', draw: humanoid({ body: '#3c64b4', pants: '#4a3a2a', hair: '#5a3a1e', belt: '#8a5c32', hat: 'band', hatColor: '#d84a3a' }) },
  { id: 2, name: 'Guarda', kind: 'outfit', draw: humanoid({ body: '#8c96a4', pants: '#4c4c58', hair: '#2a2a2a', belt: '#5a3a1e', hat: 'helm', hatColor: '#a8b0bc' }) },
  { id: 3, name: 'Mago', kind: 'outfit', draw: humanoid({ body: '#6a3c9a', pants: '#3c2458', hair: '#d8d8d8', robe: true, hat: 'pointy', hatColor: '#4a2a72' }) },
  { id: 4, name: 'Lenhadora', kind: 'outfit', draw: humanoid({ body: '#b83c34', pants: '#3a4a2a', hair: '#e0a040', belt: '#2a2a2a' }) },
  { id: 200, name: 'Gosma', kind: 'monster', draw: blob({ body: '#58b8a0', light: '#8ae0c8' }) },
  { id: 201, name: 'Morcego', kind: 'monster', draw: bat({ body: '#4a3a5a', wing: '#6a5482' }) },
  { id: 202, name: 'Espinhudo', kind: 'monster', draw: spiky({ body: '#b8803c', spikes: '#e8d8a0' }) },
  { id: 300, name: 'Ancião', kind: 'npc', draw: humanoid({ body: '#7a6a4a', pants: '#5a4a32', hair: '#e8e8e8', robe: true }) },
  { id: 301, name: 'Mercadora', kind: 'npc', draw: humanoid({ body: '#3a8a6a', pants: '#2a4a3a', hair: '#2a1a12', belt: '#f2d050', hat: 'band', hatColor: '#f2d050' }) },
];

const creaturesImg = new Image(CREATURES.length * FW * 4, FH * 4);
CREATURES.forEach((c, i) => {
  for (let dir = 0; dir < 4; dir++) for (let frame = 0; frame < 4; frame++) {
    c.draw(creaturesImg, i * FW * 4 + frame * FW, dir * FH, dir, frame);
  }
});
writeFileSync(join(OUT, 'sprites/creatures.png'), creaturesImg.toPNG());

// ---------- Efeitos (16x16): corte de espada por direção ----------
const fxImg = new Image(64, 16);
for (let dir = 0; dir < 4; dir++) {
  for (let a = 0; a < 7; a++) {
    const ang = (Math.PI / 2) * dir + (a - 3) * 0.3 + Math.PI / 2;
    for (let rr = 4; rr < 8; rr++) fxImg.set(dir * 16 + 8 + Math.cos(ang) * rr, 8 + Math.sin(ang) * rr, hex('#f4f8ff', 220 - a * 10));
  }
}
writeFileSync(join(OUT, 'sprites/effects.png'), fxImg.toPNG());

// ---------- Catálogo ----------
const catalog = {
  version: 1,
  tileSize: 16,
  sheets: {
    tiles: 'sprites/tiles.png',
    items: 'sprites/items.png',
    creatures: 'sprites/creatures.png',
    effects: 'sprites/effects.png',
  },
  tiles: Object.fromEntries(TILES.map((t, i) => [t.id, { name: t.name, sheet: 'tiles', x: i * 16, y: 0, w: 16, h: 16, solid: !!t.solid }])),
  items: Object.fromEntries(ITEMS.map((t, i) => [t.id, { name: t.name, sheet: 'items', x: i * 16, y: 0, w: 16, h: 16 }])),
  creatures: Object.fromEntries(CREATURES.map((c, i) => [c.id, {
    name: c.name, kind: c.kind, sheet: 'creatures', x: i * FW * 4, y: 0, frameW: FW, frameH: FH,
    animations: { idle: [0], walk: [1, 0, 2, 0], attack: [3] },
    directions: ['south', 'west', 'north', 'east'],
  }])),
  effects: { slash: { sheet: 'effects', x: 0, y: 0, w: 16, h: 16, perDirection: true } },
};
writeFileSync(join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');

// Itens do servidor derivam do catálogo (flags de jogo ficam no servidor).
const serverItems = {
  version: 1,
  ground: TILES.map(t => ({ id: t.id, name: t.name, flags: t.solid ? ['blocking'] : [] })),
  items: ITEMS.map(t => ({ id: t.id, name: t.name, flags: t.blocking ? ['blocking'] : [] })),
};
mkdirSync(join(ROOT, 'server/items'), { recursive: true });
writeFileSync(join(ROOT, 'server/items/items.json'), JSON.stringify(serverItems, null, 2) + '\n');
console.log('assets gerados em assets/ e server/items/items.json');
