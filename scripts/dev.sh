#!/usr/bin/env bash
# Sobe tudo para desenvolvimento: MySQL (Docker), servidor C++, cliente e editor.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --wait mysql
cmake --preset linux >/dev/null && cmake --build build --target mmo-server
[ -d node_modules ] || npm install
trap 'kill 0' EXIT
./build/server/mmo-server server &
npm run dev:client &
npm run dev:editor &
echo "Cliente: http://localhost:5173  |  Editor: http://127.0.0.1:5174"
wait
