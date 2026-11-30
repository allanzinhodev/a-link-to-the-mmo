// Compõe músicas chiptune originais de forma procedural (semente fixa) em formato tracker JSON.
// Uso: node tools/gen-music.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './lib/png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets/music');
mkdirSync(OUT, { recursive: true });

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };

function compose({ id, name, seed, bpm, root, scale, progression, bars = 8, melodyDensity = 0.6, bassPattern = [0, 8] }) {
  const r = rng(seed);
  const sc = SCALES[scale];
  const note = (degree, octave) => root + octave * 12 + sc[((degree % 7) + 7) % 7] + Math.floor(degree / 7) * 12;
  const steps = bars * 16;
  const melody = [], harmony = [], bass = [], drums = [];

  // Motivo de 2 compassos, repetido com variações.
  const motif = [];
  let deg = 4;
  for (let s = 0; s < 32; s += 2) {
    if (r() < melodyDensity) {
      deg += [-2, -1, -1, 0, 1, 1, 2, 3][(r() * 8) | 0];
      deg = Math.max(0, Math.min(11, deg));
      const len = r() < 0.3 ? 4 : 2;
      motif.push([s, deg, len]);
    }
  }
  for (let bar = 0; bar < bars; bar += 2) {
    const chord = progression[(bar / 2) % progression.length];
    const shift = bar >= bars / 2 ? (r() < 0.5 ? 2 : -1) : 0;
    for (const [s, d, len] of motif) {
      const variant = bar === bars - 2 && s >= 24 ? 0 : d + shift;
      melody.push([bar * 16 + s, note(variant, 1), len]);
    }
    for (let b = 0; b < 2; b++) {
      const base = (bar + b) * 16;
      for (const p of bassPattern) bass.push([base + p, note(chord, -1), 6]);
      for (let a = 0; a < 4; a++) harmony.push([base + a * 4, note(chord + [0, 2, 4, 2][a], 0), 3]);
      drums.push([base, 'kick', 1], [base + 8, 'snare', 1]);
      for (let h = 2; h < 16; h += 4) drums.push([base + h, 'hat', 1]);
    }
  }
  const song = {
    id, name, bpm, stepsPerBeat: 4, length: steps, loop: true,
    channels: [
      { name: 'melodia', wave: 'square', duty: 0.25, volume: 0.16, notes: melody },
      { name: 'harmonia', wave: 'square', duty: 0.5, volume: 0.07, notes: harmony },
      { name: 'baixo', wave: 'triangle', volume: 0.22, notes: bass },
      { name: 'bateria', wave: 'noise', volume: 0.08, notes: drums },
    ],
  };
  writeFileSync(join(OUT, `${id}.json`), JSON.stringify(song) + '\n');
  return id;
}

const songs = [
  compose({ id: 'vila', name: 'Praça do Vale', seed: 11, bpm: 104, root: 60, scale: 'major', progression: [0, 3, 4, 0] }),
  compose({ id: 'campos', name: 'Trilha Aberta', seed: 23, bpm: 132, root: 62, scale: 'dorian', progression: [0, 6, 3, 4], melodyDensity: 0.75 }),
  compose({ id: 'caverna', name: 'Eco nas Pedras', seed: 37, bpm: 84, root: 57, scale: 'minor', progression: [0, 5, 3, 4], melodyDensity: 0.4, bassPattern: [0, 6, 12] }),
];
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ songs }, null, 2) + '\n');
console.log('músicas geradas:', songs.join(', '));
