// Loop do jogo no cliente: predição do próprio movimento (WASM), interpolação dos outros,
// renderização e HUD.
import type { Catalog } from '../engine/catalog';
import type { Renderer } from '../engine/renderer';
import { SpriteBank, type AnimName } from '../engine/sprites';
import type { InputManager } from '../input/input';
import type { MusicPlayer } from '../audio/music';
import type { Connection } from '../net/connection';
import { BUTTON_ATTACK, ClientOp, EntityKind, EntityState, Reader, ServerOp, SUBPIXELS, TICK_MS, TILE_PX } from '../net/protocol';
import type { Body, Core } from './core';
import { newEntity, type Entity } from './entities';
import { ClientWorld } from './world';

interface Pending { seq: number; dx: number; dy: number; attack: boolean }

export interface GameEvents {
  onChat(name: string, text: string): void;
  onHealth(hp: number, max: number): void;
  onPing(ms: number): void;
}

export class Game {
  readonly world: ClientWorld;
  private sprites: SpriteBank;
  private entities = new Map<number, Entity>();
  private myId = 0;
  private speed = 72;
  private inputSeq = 0;
  private pending: Pending[] = [];
  private predicted: Body = { x: 0, y: 0, dir: 0 };
  private prevPredicted: Body = { x: 0, y: 0, dir: 0 };
  private localAttackTicks = 0;
  private lastTick = performance.now();
  private snapshotAt = performance.now();
  private accumulator = 0;
  private running = true;
  private camX = 0;
  private camY = 0;

  constructor(private r: Renderer, catalog: Catalog, images: Record<string, HTMLImageElement>, core: Core,
              private conn: Connection, private input: InputManager, private music: MusicPlayer,
              private events: GameEvents) {
    this.sprites = new SpriteBank(r, catalog, images);
    this.world = new ClientWorld(core);
    this.core = core;
    conn.onMessage = (op, rd) => this.onMessage(op, rd);
    window.setInterval(() => this.conn.send(ClientOp.Ping, w => w.u32(Math.floor(performance.now()))), 3000);
    requestAnimationFrame(t => this.frame(t));
  }
  private core: Core;

  get me(): Entity | undefined { return this.entities.get(this.myId); }

  stop() { this.running = false; }

  setOutfit(look: number) { this.conn.send(ClientOp.SetOutfit, w => w.u16(look)); }
  chat(text: string) { if (text.trim()) this.conn.send(ClientOp.Chat, w => w.str(text.trim().slice(0, 120))); }

  // ---------- Rede ----------

  private onMessage(op: number, r: Reader) {
    const now = performance.now();
    switch (op) {
      case ServerOp.Welcome: {
        this.myId = r.u32();
        this.world.reset(r.u16(), r.u16());
        this.speed = r.u16();
        break;
      }
      case ServerOp.Pong: this.events.onPing(Math.round(now - r.u32())); break;
      case ServerOp.Chunk: this.world.readChunk(r); break;
      case ServerOp.EntityAdd: {
        const id = r.u32(), kind = r.u8() as EntityKind, name = r.str(), look = r.u16();
        const x = r.i32(), y = r.i32(), dir = r.u8(), hp = r.u16(), maxHp = r.u16();
        this.entities.set(id, newEntity(id, kind, name, look, x, y, dir, hp, maxHp));
        if (id === this.myId) {
          this.predicted = this.prevPredicted = { x, y, dir };
          this.events.onHealth(hp, maxHp);
        }
        break;
      }
      case ServerOp.EntityRemove: this.entities.delete(r.u32()); break;
      case ServerOp.Snapshot: {
        r.u32(); // tick do servidor
        const ack = r.u32();
        const n = r.u16();
        this.snapshotAt = now;
        for (let i = 0; i < n; i++) {
          const id = r.u32(), x = r.i32(), y = r.i32(), dir = r.u8(), state = r.u8() as EntityState, hp = r.u16();
          const e = this.entities.get(id);
          if (!e) continue;
          e.px = e.x; e.py = e.y;
          e.x = x; e.y = y;
          if (state === EntityState.Attack && e.state !== EntityState.Attack) e.attackStart = now;
          e.state = state;
          if (e.hp !== hp && id === this.myId) this.events.onHealth(hp, e.maxHp);
          e.hp = hp;
          if (id !== this.myId) e.dir = dir;
          else this.reconcile(ack, { x, y, dir }, state);
        }
        break;
      }
      case ServerOp.Damage: {
        const target = this.entities.get(r.u32());
        r.u32();
        r.u16();
        if (target) target.hurtUntil = now + 250;
        if (target?.id === this.myId) navigator.vibrate?.(40);
        break;
      }
      case ServerOp.OutfitChanged: {
        const e = this.entities.get(r.u32());
        const look = r.u16();
        if (e) e.look = look;
        break;
      }
      case ServerOp.Chat: {
        const e = this.entities.get(r.u32());
        const name = r.str(), text = r.str();
        if (e) e.bubble = { text, until: now + 4000 };
        this.events.onChat(name, text);
        break;
      }
    }
  }

  // Volta para a posição oficial do servidor e reaplica os inputs que ele ainda não processou.
  private reconcile(ack: number, server: Body, state: EntityState) {
    this.pending = this.pending.filter(p => p.seq > ack);
    let b = { ...server, dir: this.predicted.dir };
    if (state === EntityState.Dead || state === EntityState.Hurt) {
      this.pending = [];
      b = server;
    }
    for (const p of this.pending) b = this.core.step(b, p.dx, p.dy, this.speed);
    // Erro pequeno: suaviza; erro grande (knockback, teleporte): pula direto.
    const err = Math.hypot(b.x - this.predicted.x, b.y - this.predicted.y);
    if (err > SUBPIXELS * 24) this.prevPredicted = b;
    this.predicted = b;
  }

  // ---------- Simulação local a 20 ticks/s ----------

  private tick() {
    const me = this.me;
    if (!me) return;
    const inp = this.input.read();
    const seq = ++this.inputSeq;
    this.conn.send(ClientOp.Input, w => w.u32(seq).i8(inp.dx).i8(inp.dy).u8(inp.attack ? BUTTON_ATTACK : 0));
    this.prevPredicted = { ...this.predicted };

    if (inp.attack && this.localAttackTicks <= 0) { this.localAttackTicks = 6; me.attackStart = performance.now(); }
    const blocked = this.localAttackTicks > 0 || me.state === EntityState.Dead || me.state === EntityState.Hurt;
    if (this.localAttackTicks > 0) this.localAttackTicks--;
    const dx = blocked ? 0 : inp.dx, dy = blocked ? 0 : inp.dy;
    this.pending.push({ seq, dx, dy, attack: inp.attack });
    this.predicted = this.core.step(this.predicted, dx, dy, this.speed);
    me.dir = this.predicted.dir;
    me.state = blocked ? me.state : (dx || dy ? EntityState.Walk : EntityState.Idle);
    if (this.localAttackTicks > 0) me.state = EntityState.Attack;

    // Música por região.
    const tx = Math.floor(this.predicted.x / SUBPIXELS / TILE_PX), ty = Math.floor(this.predicted.y / SUBPIXELS / TILE_PX);
    const g = this.world.groundAt(tx, ty);
    this.music.play(g === 7 || g === 8 ? 'caverna' : (Math.abs(tx - 128) < 30 && Math.abs(ty - 124) < 26 ? 'vila' : 'campos'));
  }

  // ---------- Renderização ----------

  private frame(t: number) {
    if (!this.running) return;
    requestAnimationFrame(tt => this.frame(tt));
    this.accumulator += Math.min(250, t - this.lastTick);
    this.lastTick = t;
    while (this.accumulator >= TICK_MS) { this.tick(); this.accumulator -= TICK_MS; }
    this.render(t);
  }

  private render(now: number) {
    const r = this.r;
    r.resize(12);
    r.begin();
    const me = this.me;
    if (!me) { r.end(); return; }

    const alpha = this.accumulator / TICK_MS;
    const myX = (this.prevPredicted.x + (this.predicted.x - this.prevPredicted.x) * alpha) / SUBPIXELS;
    const myY = (this.prevPredicted.y + (this.predicted.y - this.prevPredicted.y) * alpha) / SUBPIXELS;

    // Câmera centrada no jogador, presa às bordas do mapa.
    const mapW = this.world.width * TILE_PX, mapH = this.world.height * TILE_PX;
    this.camX = Math.round(Math.max(0, Math.min(mapW - r.width, myX - r.width / 2)));
    this.camY = Math.round(Math.max(0, Math.min(mapH - r.height, myY - 8 - r.height / 2)));
    if (r.width > mapW) this.camX = Math.round((mapW - r.width) / 2);

    const tx0 = Math.floor(this.camX / TILE_PX), ty0 = Math.floor(this.camY / TILE_PX);
    const tx1 = Math.ceil((this.camX + r.width) / TILE_PX), ty1 = Math.ceil((this.camY + r.height) / TILE_PX);

    // Chão.
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const g = this.world.groundAt(tx, ty);
        if (g) this.sprites.tile(g, tx * TILE_PX - this.camX, ty * TILE_PX - this.camY);
      }

    // Itens e criaturas ordenados pela base (y).
    // Itens maiores que um tile (casas, árvores) são ancorados embaixo: varre uma margem extra.
    const drawables: { y: number; draw: () => void }[] = [];
    for (let ty = ty0 - 1; ty <= ty1 + 5; ty++)
      for (let tx = tx0 - 2; tx <= tx1 + 2; tx++) {
        const stack = this.world.items.get(ty * this.world.width + tx);
        if (!stack) continue;
        const sx = tx * TILE_PX - this.camX, sy = ty * TILE_PX - this.camY;
        drawables.push({ y: (ty + 1) * TILE_PX - 1, draw: () => { for (const id of stack) this.sprites.item(id, sx, sy); } });
      }
    const sa = Math.min(1, (now - this.snapshotAt) / TICK_MS);
    for (const e of this.entities.values()) {
      const isMe = e.id === this.myId;
      const ex = isMe ? myX : (e.px + (e.x - e.px) * sa) / SUBPIXELS;
      const ey = isMe ? myY : (e.py + (e.y - e.py) * sa) / SUBPIXELS;
      drawables.push({ y: ey, draw: () => this.drawEntity(e, ex - this.camX, ey - this.camY, now) });
    }
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    // Barras de vida dos monstros feridos e nomes dos jogadores.
    for (const e of this.entities.values()) {
      const isMe = e.id === this.myId;
      const ex = (isMe ? myX : (e.px + (e.x - e.px) * sa) / SUBPIXELS) - this.camX;
      const ey = (isMe ? myY : (e.py + (e.y - e.py) * sa) / SUBPIXELS) - this.camY;
      if (e.kind === EntityKind.Monster && e.hp < e.maxHp) {
        r.rect(ex - 8, ey - 24, 16, 2, [0.1, 0.1, 0.1]);
        r.rect(ex - 8, ey - 24, (16 * e.hp) / e.maxHp, 2, [0.85, 0.2, 0.2]);
      }
    }
    r.end();
    this.drawLabels(now, myX, myY, sa);
  }

  private drawEntity(e: Entity, x: number, y: number, now: number) {
    const dead = e.state === EntityState.Dead;
    const anim: AnimName = e.state === EntityState.Attack ? 'attack' : e.state === EntityState.Walk ? 'walk' : 'idle';
    const hurt = now < e.hurtUntil;
    const blink = hurt && Math.floor(now / 60) % 2 === 0;
    this.r.rect(x - 5, y - 1, 10, 3, [0.05, 0.05, 0.05], 0.25); // sombra
    this.sprites.creature(e.look, e.dir, anim, anim === 'attack' ? now - e.attackStart : now, x, y,
      { alpha: dead ? 0.35 : 1, tint: blink ? [1, 1, 1] : undefined });
    // Outfits sem quadros de ataque próprios ganham o efeito de corte por cima.
    if (e.state === EntityState.Attack && now - e.attackStart < 200 && this.sprites.attackFrames(e.look) <= 1) {
      const off = [[-8, 0], [-22, -16], [-8, -30], [6, -16]][e.dir];
      this.sprites.effect('slash', e.dir, x + off[0], y + off[1], 1 - (now - e.attackStart) / 200);
    }
  }

  // Nomes e balões de fala ficam numa camada HTML por cima (texto nítido em qualquer escala).
  private labels = document.getElementById('labels')!;
  private labelEls = new Map<number, HTMLDivElement>();
  private drawLabels(now: number, myX: number, myY: number, sa: number) {
    const scale = this.r.scale / (window.devicePixelRatio || 1);
    const seen = new Set<number>();
    for (const e of this.entities.values()) {
      const showName = e.kind !== EntityKind.Monster;
      const bubble = e.bubble && e.bubble.until > now ? e.bubble.text : '';
      if (!showName && !bubble) continue;
      seen.add(e.id);
      let el = this.labelEls.get(e.id);
      if (!el) { el = document.createElement('div'); el.className = 'label'; this.labels.appendChild(el); this.labelEls.set(e.id, el); }
      const isMe = e.id === this.myId;
      const ex = isMe ? myX : (e.px + (e.x - e.px) * sa) / SUBPIXELS;
      const ey = isMe ? myY : (e.py + (e.y - e.py) * sa) / SUBPIXELS;
      el.style.transform = `translate(${(ex - this.camX) * scale}px, ${(ey - this.camY - 24) * scale}px) translate(-50%, -100%)`;
      const html = (bubble ? `<span class="bubble">${escapeHtml(bubble)}</span>` : '') + (showName ? `<span class="name">${escapeHtml(e.name)}</span>` : '');
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    }
    for (const [id, el] of this.labelEls) if (!seen.has(id)) { el.remove(); this.labelEls.delete(id); }
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
