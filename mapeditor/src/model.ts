// Modelo do mapa como o servidor lê (server/world/map.json), com desfazer.
export interface MapFile {
  version: number; name: string; width: number; height: number;
  spawnPoint: { x: number; y: number };
  ground: string[]; items: number[][];
}
export interface Spawn { monster: string; x: number; y: number; radius: number; count: number; respawnSeconds: number }
export interface Npc { file: string; data: { name: string; look: number; x: number; y: number; [k: string]: unknown } }

type Change = { i: number; ground: number; items: number[] | undefined };

export class MapModel {
  name = '';
  width = 0;
  height = 0;
  spawnPoint = { x: 0, y: 0 };
  ground = new Uint16Array(0);
  items = new Map<number, number[]>();
  dirty = false;
  private undoStack: Change[][] = [];
  private batch: Change[] | null = null;
  private touched = new Set<number>();

  load(m: MapFile) {
    this.name = m.name;
    this.width = m.width;
    this.height = m.height;
    this.spawnPoint = { ...m.spawnPoint };
    this.ground = new Uint16Array(m.width * m.height);
    m.ground.forEach((row, y) => row.split(',').forEach((g, x) => (this.ground[y * m.width + x] = Number(g))));
    this.items.clear();
    for (const [x, y, ...ids] of m.items) this.items.set(y * m.width + x, ids);
  }

  serialize(): string {
    const head = { version: 1, name: this.name, width: this.width, height: this.height, spawnPoint: this.spawnPoint };
    const rows: string[] = [];
    for (let y = 0; y < this.height; y++) rows.push(Array.from(this.ground.subarray(y * this.width, (y + 1) * this.width)).join(','));
    const items = [...this.items.entries()].filter(([, ids]) => ids.length).sort((a, b) => a[0] - b[0])
      .map(([i, ids]) => [i % this.width, Math.floor(i / this.width), ...ids]);
    return JSON.stringify(head, null, 2).replace(/\n}$/, ',\n') +
      '  "ground": [\n' + rows.map(r => `    "${r}"`).join(',\n') + '\n  ],\n' +
      '  "items": [\n' + items.map(i => `    [${i.join(',')}]`).join(',\n') + '\n  ]\n}\n';
  }

  inside(x: number, y: number) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

  beginStroke() { this.batch = []; this.touched.clear(); }
  endStroke() {
    if (this.batch?.length) this.undoStack.push(this.batch);
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.batch = null;
  }

  private record(i: number) {
    if (!this.batch || this.touched.has(i)) return;
    this.touched.add(i);
    this.batch.push({ i, ground: this.ground[i], items: this.items.get(i)?.slice() });
    this.dirty = true;
  }

  setGround(x: number, y: number, id: number) {
    if (!this.inside(x, y)) return;
    const i = y * this.width + x;
    if (this.ground[i] === id) return;
    this.record(i);
    this.ground[i] = id;
  }

  addItem(x: number, y: number, id: number) {
    if (!this.inside(x, y)) return;
    const i = y * this.width + x;
    const stack = this.items.get(i) ?? [];
    if (stack[stack.length - 1] === id || stack.length >= 8) return;
    this.record(i);
    this.items.set(i, [...stack, id]);
  }

  removeTop(x: number, y: number) {
    if (!this.inside(x, y)) return;
    const i = y * this.width + x;
    const stack = this.items.get(i);
    if (!stack?.length) return;
    this.record(i);
    if (stack.length === 1) this.items.delete(i); else this.items.set(i, stack.slice(0, -1));
  }

  fill(x: number, y: number, id: number) {
    if (!this.inside(x, y)) return;
    const target = this.ground[y * this.width + x];
    if (target === id) return;
    const queue = [[x, y]];
    let n = 0;
    while (queue.length && n < 20000) {
      const [cx, cy] = queue.pop()!;
      if (!this.inside(cx, cy) || this.ground[cy * this.width + cx] !== target) continue;
      this.setGround(cx, cy, id);
      n++;
      queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  }

  undo() {
    const batch = this.undoStack.pop();
    if (!batch) return;
    for (const c of batch.reverse()) {
      this.ground[c.i] = c.ground;
      if (c.items) this.items.set(c.i, c.items); else this.items.delete(c.i);
    }
    this.dirty = true;
  }
}
