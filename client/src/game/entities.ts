import { EntityKind, EntityState } from '../net/protocol';

export interface Entity {
  id: number;
  kind: EntityKind;
  name: string;
  look: number;
  // Posição em subpixels: anterior e atual (para interpolar entre snapshots).
  px: number; py: number;
  x: number; y: number;
  dir: number;
  state: EntityState;
  hp: number;
  maxHp: number;
  hurtUntil: number;
  bubble?: { text: string; until: number };
  attackStart: number;
}

export function newEntity(id: number, kind: EntityKind, name: string, look: number, x: number, y: number, dir: number, hp: number, maxHp: number): Entity {
  return { id, kind, name, look, px: x, py: y, x, y, dir, state: EntityState.Idle, hp, maxHp, hurtUntil: 0, attackStart: 0 };
}
