// Confere se os opcodes e constantes do protocolo batem entre o C++ e o TypeScript.
// Uso: node tools/check-protocol.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cpp = readFileSync(join(ROOT, 'core/include/core/protocol.h'), 'utf8') + readFileSync(join(ROOT, 'core/include/core/fixed.h'), 'utf8');
const ts = readFileSync(join(ROOT, 'client/src/net/protocol.ts'), 'utf8');

function enumValues(src, name, isCpp) {
  const re = isCpp ? new RegExp(`enum class ${name}[^{]*\\{([^}]*)\\}`) : new RegExp(`enum ${name} \\{([^}]*)\\}`);
  const body = src.match(re)?.[1];
  if (!body) throw new Error(`enum ${name} não encontrado (${isCpp ? 'C++' : 'TS'})`);
  return Object.fromEntries([...body.replace(/\/\/.*$/gm, '').matchAll(/(\w+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/g)].map(m => [m[1], Number(m[2])]));
}
function constant(src, name) {
  const m = src.match(new RegExp(`${name}\\s*=\\s*(0x[0-9a-fA-F]+|\\d+)`));
  return m ? Number(m[1]) : undefined;
}

let errors = 0;
for (const e of ['ClientOp', 'ServerOp', 'EntityKind', 'EntityState']) {
  const a = enumValues(cpp, e, true), b = enumValues(ts, e, false);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (a[k] !== b[k]) { console.error(`${e}.${k}: C++=${a[k]} TS=${b[k]}`); errors++; }
}
for (const c of ['VERSION', 'MAX_MESSAGE_SIZE', 'BUTTON_ATTACK', 'MAX_CHAT_LENGTH', 'SUBPIXELS', 'CHUNK_TILES', 'TICK_RATE']) {
  const a = constant(cpp, c), b = constant(ts, c);
  if (a !== b) { console.error(`${c}: C++=${a} TS=${b}`); errors++; }
}
if (errors) { console.error(`${errors} diferença(s) no protocolo`); process.exit(1); }
console.log('protocolo C++ e TypeScript batem');
