// Espelho de core/include/core/protocol.h. tools/check-protocol.mjs confere se os dois batem.
export const VERSION = 1;
export const MAX_MESSAGE_SIZE = 4096;
export const BUTTON_ATTACK = 1;
export const MAX_CHAT_LENGTH = 120;

export const SUBPIXELS = 16;
export const TILE_PX = 16;
export const CHUNK_TILES = 32;
export const TICK_RATE = 20;
export const TICK_MS = 1000 / TICK_RATE;

export enum ClientOp {
  Hello = 0x01,
  Ping = 0x02,
  Input = 0x10,
  SetOutfit = 0x20,
  Chat = 0x30,
}

export enum ServerOp {
  Welcome = 0x81,
  Pong = 0x82,
  Chunk = 0x83,
  EntityAdd = 0x84,
  EntityRemove = 0x85,
  Snapshot = 0x86,
  Damage = 0x87,
  OutfitChanged = 0x88,
  Chat = 0x89,
  Kick = 0x8f,
}

export enum EntityKind { Player = 0, Monster = 1, Npc = 2 }
export enum EntityState { Idle = 0, Walk = 1, Attack = 2, Hurt = 3, Dead = 4 }

const enc = new TextEncoder();
const dec = new TextDecoder();

export class Reader {
  private o = 0;
  private dv: DataView;
  constructor(buf: ArrayBuffer) { this.dv = new DataView(buf); }
  u8() { return this.dv.getUint8(this.o++); }
  i8() { return this.dv.getInt8(this.o++); }
  u16() { const v = this.dv.getUint16(this.o, true); this.o += 2; return v; }
  u32() { const v = this.dv.getUint32(this.o, true); this.o += 4; return v; }
  i32() { const v = this.dv.getInt32(this.o, true); this.o += 4; return v; }
  str() { const n = this.u16(); const s = dec.decode(new Uint8Array(this.dv.buffer, this.o, n)); this.o += n; return s; }
}

export class Writer {
  private buf = new ArrayBuffer(512);
  private dv = new DataView(this.buf);
  private o = 0;
  u8(v: number) { this.dv.setUint8(this.o++, v); return this; }
  i8(v: number) { this.dv.setInt8(this.o++, v); return this; }
  u16(v: number) { this.dv.setUint16(this.o, v, true); this.o += 2; return this; }
  u32(v: number) { this.dv.setUint32(this.o, v, true); this.o += 4; return this; }
  str(s: string) {
    const b = enc.encode(s);
    this.u16(b.length);
    new Uint8Array(this.buf, this.o, b.length).set(b);
    this.o += b.length;
    return this;
  }
  bytes() { return this.buf.slice(0, this.o); }
}
