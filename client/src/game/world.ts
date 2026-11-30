// Mapa conhecido pelo cliente, montado a partir dos chunks enviados pelo servidor.
import { CHUNK_TILES, Reader } from '../net/protocol';
import type { Core } from './core';

export class ClientWorld {
  width = 0;
  height = 0;
  ground = new Uint16Array(0);
  items = new Map<number, number[]>(); // índice do tile -> pilha de itens
  loaded = new Uint8Array(0);

  constructor(private core: Core) {}

  reset(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.ground = new Uint16Array(w * h);
    this.loaded = new Uint8Array(w * h);
    this.items.clear();
    this.core.resize(w, h);
  }

  readChunk(r: Reader) {
    const cx = r.u16(), cy = r.u16();
    const N = CHUNK_TILES * CHUNK_TILES;
    const idx: number[] = [];
    for (let i = 0; i < N; i++) {
      const x = cx * CHUNK_TILES + (i % CHUNK_TILES), y = cy * CHUNK_TILES + Math.floor(i / CHUNK_TILES);
      const g = r.u16(), n = r.u8();
      const stack: number[] = [];
      for (let k = 0; k < n; k++) stack.push(r.u16());
      if (x >= this.width || y >= this.height) { idx.push(-1); continue; }
      const t = y * this.width + x;
      idx.push(t);
      this.ground[t] = g;
      this.loaded[t] = 1;
      if (stack.length) this.items.set(t, stack); else this.items.delete(t);
    }
    let bits = 0;
    for (let i = 0; i < N; i++) {
      if (i % 8 === 0) bits = r.u8();
      const t = idx[i];
      if (t >= 0) this.core.setSolid(t % this.width, Math.floor(t / this.width), (bits >> (i % 8) & 1) === 1);
    }
  }

  groundAt(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return 0;
    return this.ground[ty * this.width + tx];
  }
}
