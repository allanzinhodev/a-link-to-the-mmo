// Desenha tiles, itens e criaturas a partir do catálogo.
import type { Catalog } from './catalog';
import type { Renderer, Texture } from './renderer';

export type AnimName = 'idle' | 'walk' | 'attack';

export class SpriteBank {
  readonly textures: Record<string, Texture> = {};

  constructor(readonly r: Renderer, readonly catalog: Catalog, images: Record<string, HTMLImageElement>) {
    for (const [k, img] of Object.entries(images)) this.textures[k] = r.texture(img);
  }

  tile(id: number, x: number, y: number) {
    const t = this.catalog.tiles[id];
    if (t) this.r.draw(this.textures[t.sheet], t.x, t.y, t.w, t.h, x, y);
  }

  item(id: number, x: number, y: number, alpha = 1) {
    const t = this.catalog.items[id];
    if (t) this.r.draw(this.textures[t.sheet], t.x, t.y, t.w, t.h, x, y, { alpha });
  }

  // (x, y) = centro dos pés, em pixels de jogo.
  creature(look: number, dir: number, anim: AnimName, timeMs: number, x: number, y: number,
           opts?: { alpha?: number; tint?: [number, number, number] }) {
    const c = this.catalog.creatures[look];
    if (!c) return;
    const frames = c.animations[anim] ?? c.animations.idle;
    const frame = frames[Math.floor(timeMs / 130) % frames.length];
    this.r.draw(this.textures[c.sheet], c.x + frame * c.frameW, c.y + dir * c.frameH, c.frameW, c.frameH,
      Math.round(x - c.frameW / 2), Math.round(y - c.frameH + 4), opts);
  }

  effect(name: string, dir: number, x: number, y: number, alpha = 1) {
    const e = this.catalog.effects[name];
    if (!e) return;
    this.r.draw(this.textures[e.sheet], e.x + (e.perDirection ? dir * e.w : 0), e.y, e.w, e.h, x, y, { alpha });
  }
}
