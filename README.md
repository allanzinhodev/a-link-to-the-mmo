# a-link-to-the-mmo

Motor de MMO action RPG top-down **original**, para web (responsivo em celular, tablet e desktop)
e, depois, Android. Nenhum asset, mapa, personagem ou música vem de jogos existentes: tudo em
`/assets` e `/server/world` é placeholder gerado pelos scripts de `/tools`.

O design completo está em [docs/DESIGN.md](docs/DESIGN.md).

## Estrutura

| Pasta | O que tem |
|---|---|
| `core/` | Núcleo C++ de movimento e colisão, usado pelo servidor e compilado para WebAssembly no cliente |
| `server/` | Servidor C++ (Boost.Beast, MySQL, Lua, libsodium) |
| `server/world/` | Mapa (um andar só), respawn, monstros e NPCs |
| `server/items/` | Catálogo de itens com flags de jogo |
| `server/scripts/` | Lua: IA de monstros, NPCs e ações |
| `assets/` | Spritesheets PNG, `catalog.json` e músicas chiptune |
| `client/` | Cliente web (TypeScript + WebGL2 + WebAudio) |
| `mapeditor/` | Editor de mapa e gerenciador de assets no navegador |
| `tools/` | Geradores de placeholders, teste de fumaça e checagem do protocolo |

## Rodar em desenvolvimento

Linux/macOS: `scripts/dev.sh`. Windows: `scripts/dev.ps1` (precisa de Visual Studio 2022, CMake,
vcpkg com `VCPKG_ROOT`, Node 20+ e Docker Desktop).

Os scripts sobem o MySQL no Docker, compilam e iniciam o servidor (porta 7172), o cliente
(http://localhost:5173) e o editor (http://127.0.0.1:5174). No celular, abra o endereço de
rede que o Vite mostra (o celular precisa estar na mesma rede).

Outros comandos:

```bash
npm run smoke            # teste de fumaça do servidor (cadastro, login, WebSocket, movimento)
npm run check:protocol   # confere se os opcodes do C++ e do TypeScript batem
npm run build:wasm       # recompila o núcleo para WASM (precisa do Emscripten)
npm run gen:assets       # regenera sprites/músicas placeholder (sobrescreve edições do editor)
```

## Produção

`docker compose --profile full up -d --build` sobe MySQL, servidor e Caddy. O Caddy termina o
TLS (HTTPS/WSS), serve o cliente compilado (`npm run build`) e encaminha `/api` e `/ws` para o
servidor, que não fica exposto. Defina `SITE_ADDRESS=seu.dominio.com` para o certificado real.

## Controles

- Teclado: WASD ou setas para andar, Espaço ou J para atacar, Enter para o chat.
- Gamepad: analógico ou direcional, botão A ou X para atacar.
- Toque: arraste na metade esquerda para andar, toque em ⚔ para atacar.
