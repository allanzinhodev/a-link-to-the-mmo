// Gerenciador de assets (papel do ObjectBuilder): lista o catálogo, edita nomes e flags
// e importa PNGs novos para as spritesheets. Grava assets/catalog.json, as spritesheets
// e server/items/items.json.
import type { Catalog, CreatureDef, SpriteRect } from '../../client/src/engine/catalog';
import { readJson, write } from './files';

type Category = 'tiles' | 'items' | 'creatures';
interface ServerItems { version: number; ground: { id: number; name: string; flags: string[] }[]; items: { id: number; name: string; flags: string[] }[] }

const LABELS: Record<Category, string> = { tiles: 'Chão', items: 'Itens', creatures: 'Criaturas' };
const HINTS: Record<Category, string> = {
  tiles: 'PNG de 16×16 px. Vira um novo tipo de chão.',
  items: 'PNG de 16×16 px. Vira um novo item de mapa.',
  creatures: 'PNG de 64×96 px: 4 colunas (parado, passo A, passo B, ataque) × 4 linhas (sul, oeste, norte, leste), frames de 16×24.',
};

export class AssetManager {
  private cat: Category = 'tiles';
  private sheets: Record<string, HTMLCanvasElement> = {};
  private dirtySheets = new Set<string>();
  private serverItems: ServerItems | null = null;
  private dirty = false;

  constructor(private catalog: Catalog, images: Record<string, HTMLImageElement>, private status: (t: string) => void, private reload: () => void) {
    for (const [k, img] of Object.entries(images)) {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      this.sheets[k] = c;
    }
    void readJson<ServerItems>('server/items/items.json').then(s => (this.serverItems = s));
    this.categories();
    this.grid();
    document.getElementById('import-go')!.onclick = () => void this.importPng();
    document.getElementById('save')!.addEventListener('click', () => { if (this.dirty) void this.save(); });
    window.setInterval(() => this.animate(), 140);
  }

  private categories() {
    const box = document.getElementById('asset-cats')!;
    box.innerHTML = '';
    for (const c of Object.keys(LABELS) as Category[]) {
      const b = document.createElement('button');
      b.textContent = LABELS[c];
      b.setAttribute('aria-pressed', String(c === this.cat));
      b.onclick = () => { this.cat = c; this.categories(); this.grid(); };
      box.append(b);
    }
    document.getElementById('import-hint')!.textContent = HINTS[this.cat];
    (document.getElementById('import-blocking')!.parentElement as HTMLElement).hidden = this.cat === 'creatures';
    (document.getElementById('import-kind')!.parentElement as HTMLElement).hidden = this.cat !== 'creatures';
  }

  private flags(id: number) {
    const list = this.cat === 'tiles' ? this.serverItems?.ground : this.serverItems?.items;
    return list?.find(i => i.id === id);
  }

  private grid() {
    const box = document.getElementById('asset-grid')!;
    box.innerHTML = '';
    for (const [id, def] of Object.entries(this.catalog[this.cat])) {
      const card = document.createElement('div');
      card.className = 'asset-card';
      const c = document.createElement('canvas');
      const isCreature = this.cat === 'creatures';
      const d = def as SpriteRect & CreatureDef;
      c.width = isCreature ? d.frameW : d.w;
      c.height = isCreature ? d.frameH : d.h;
      c.style.width = `${c.width * 4}px`;
      c.dataset.id = id;
      this.drawPreview(c, d, 0);
      const name = document.createElement('input');
      name.value = d.name;
      name.onchange = () => {
        d.name = name.value;
        const f = this.flags(Number(id));
        if (f) f.name = name.value;
        this.markDirty();
      };
      const small = document.createElement('small');
      small.textContent = `#${id}${isCreature ? ' · ' + d.kind : ''}`;
      card.append(c, name, small);
      if (!isCreature) {
        const f = this.flags(Number(id));
        const l = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!f?.flags.includes('blocking');
        cb.onchange = () => {
          if (!f) return;
          f.flags = cb.checked ? [...new Set([...f.flags, 'blocking'])] : f.flags.filter(x => x !== 'blocking');
          if (this.cat === 'tiles') d.solid = cb.checked;
          this.markDirty();
        };
        l.append(cb, ' bloqueia');
        card.append(l);
      }
      box.append(card);
    }
  }

  private frame = 0;
  private animate() {
    if (this.cat !== 'creatures' || document.getElementById('tab-assets')!.hidden) return;
    this.frame++;
    for (const c of document.querySelectorAll<HTMLCanvasElement>('#asset-grid canvas')) {
      const d = this.catalog.creatures[c.dataset.id!];
      if (d) this.drawPreview(c, d as SpriteRect & CreatureDef, this.frame);
    }
  }

  // Criaturas giram pelas 4 direções andando.
  private drawPreview(c: HTMLCanvasElement, d: SpriteRect & CreatureDef, t: number) {
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    const sheet = this.sheets[d.sheet];
    if (this.cat === 'creatures' && d.frameW) {
      const walk = d.animations.walk ?? [0];
      const frame = walk[t % walk.length], dir = Math.floor(t / 8) % 4;
      ctx.drawImage(sheet, d.x + frame * d.frameW, d.y + dir * d.frameH, d.frameW, d.frameH, 0, 0, d.frameW, d.frameH);
    } else {
      ctx.drawImage(sheet, d.x, d.y, d.w, d.h, 0, 0, d.w, d.h);
    }
  }

  private markDirty() {
    this.dirty = true;
    this.status('Assets alterados: clique em Salvar.');
  }

  private async importPng() {
    const file = (document.getElementById('import-file') as HTMLInputElement).files?.[0];
    const name = (document.getElementById('import-name') as HTMLInputElement).value.trim();
    if (!file || !name) return this.status('Escolha um PNG e dê um nome.');
    const img = await createImageBitmap(file);
    const creature = this.cat === 'creatures';
    const [w, h] = creature ? [64, 96] : [16, 16];
    if (img.width !== w || img.height !== h) return this.status(`O PNG precisa ter ${w}×${h} px (este tem ${img.width}×${img.height}).`);

    const sheetKey = this.cat;
    const old = this.sheets[sheetKey];
    const grown = document.createElement('canvas');
    grown.width = old.width + w;
    grown.height = Math.max(old.height, h);
    const ctx = grown.getContext('2d')!;
    ctx.drawImage(old, 0, 0);
    ctx.drawImage(img, old.width, 0);
    this.sheets[sheetKey] = grown;
    this.dirtySheets.add(sheetKey);

    const ids = Object.keys(this.catalog[this.cat]).map(Number);
    const base = this.cat === 'tiles' ? 1 : this.cat === 'items' ? 100 : 1;
    let id = Math.max(base - 1, ...ids) + 1;
    if (creature) {
      const kind = (document.getElementById('import-kind') as HTMLSelectElement).value as CreatureDef['kind'];
      const ranges = { outfit: 1, monster: 200, npc: 300 };
      id = Math.max(ranges[kind] - 1, ...ids.filter(i => i >= ranges[kind] && i < ranges[kind] + 100)) + 1;
      this.catalog.creatures[id] = {
        name, kind, sheet: sheetKey, x: old.width, y: 0, frameW: 16, frameH: 24,
        animations: { idle: [0], walk: [1, 0, 2, 0], attack: [3] }, directions: ['south', 'west', 'north', 'east'],
      };
    } else {
      const blocking = (document.getElementById('import-blocking') as HTMLInputElement).checked;
      (this.catalog[this.cat] as Record<string, SpriteRect>)[id] = { name, sheet: sheetKey, x: old.width, y: 0, w, h, ...(this.cat === 'tiles' ? { solid: blocking } : {}) };
      const list = this.cat === 'tiles' ? this.serverItems!.ground : this.serverItems!.items;
      list.push({ id, name, flags: blocking ? ['blocking'] : [] });
    }
    this.markDirty();
    this.grid();
    this.status(`"${name}" adicionado como #${id}. Clique em Salvar.`);
  }

  private async save() {
    try {
      for (const key of this.dirtySheets) {
        const b64 = this.sheets[key].toDataURL('image/png').split(',')[1];
        await write(`assets/${this.catalog.sheets[key]}`, { base64: b64 });
      }
      await write('assets/catalog.json', { text: JSON.stringify(this.catalog, null, 2) + '\n' });
      if (this.serverItems) await write('server/items/items.json', { text: JSON.stringify(this.serverItems, null, 2) + '\n' });
      this.dirty = false;
      this.dirtySheets.clear();
      this.status('Assets salvos. Recarregando…');
      setTimeout(this.reload, 600);
    } catch (err) { this.status('Erro ao salvar assets: ' + (err as Error).message); }
  }
}
