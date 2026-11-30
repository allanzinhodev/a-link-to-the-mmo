# Servidor

C++20 com Boost.Asio/Beast, MySQL/MariaDB, Lua 5.4 e libsodium. Inspirado nas ideias do
forgottenserver (config.lua, scripts Lua, prepared statements, limites de pacotes), escrito do zero.

## Compilar

Linux (Ubuntu/Debian):

```bash
sudo apt install build-essential cmake ninja-build libboost-dev liblua5.4-dev libmariadb-dev libsodium-dev
cmake -S . -B build -G Ninja && cmake --build build
```

Windows: veja `CMakePresets.json` na raiz (Visual Studio 2022 + vcpkg).

## Rodar

```bash
docker compose up -d mysql      # ou um MariaDB/MySQL local com o usuário do config.lua
./build/server/mmo-server server
```

O servidor aplica `schema.sql` ao iniciar. A porta 7172 atende:

| Rota | O que faz |
|---|---|
| `POST /api/register` | `{account, password}` cria a conta (senha em Argon2id) |
| `POST /api/login` | `{account, password}` devolve `{session, characters, outfits}` |
| `POST /api/characters` | `{session, name, look}` cria personagem |
| `POST /api/play` | `{session, characterId}` devolve um token de jogo de uso único (60 s) |
| `GET /api/status` | jogadores online |
| `GET /ws` (WebSocket) | jogo; o primeiro pacote é `Hello` com o token |

Em produção o servidor fica atrás de um proxy com TLS (veja `docker-compose.yml` e `Caddyfile`).

## Pastas

- `world/`: `map.json`, `spawns.json`, `monsters.json`, `npcs/`
- `items/items.json`: catálogo de itens com flags de jogo
- `scripts/`: Lua (veja `scripts/README.md`)
