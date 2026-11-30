#!/usr/bin/env bash
# Compila o núcleo para WebAssembly (precisa do Emscripten no PATH: source emsdk_env.sh).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p ../client/src/wasm
em++ -O2 -std=c++20 -Iinclude src/movement.cpp src/wasm_api.cpp \
  -sSTANDALONE_WASM=0 -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web \
  -sEXPORTED_FUNCTIONS=_core_grid_resize,_core_grid_set,_core_step,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAP32 -sALLOW_MEMORY_GROWTH=1 \
  -o ../client/src/wasm/core.mjs
echo "WASM gerado em client/src/wasm/core.mjs + core.wasm"
