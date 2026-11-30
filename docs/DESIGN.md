# Design do motor (marco 1)

Decisões fechadas na entrevista de design (grill-me) com o Allan em 2026-11-30.

O motor é **original**: um action RPG top-down multiplayer no estilo dos jogos de 16 bits.
Nenhum asset, mapa, personagem, música ou visual vem de jogos existentes. Tudo que está em
`/assets` e `/server/world` é placeholder gerado por scripts deste repositório.

## Stack

| Parte | Tecnologia |
|---|---|
| Servidor | C++20, CMake, Boost.Asio + Boost.Beast (HTTP e WebSocket), MySQL/MariaDB, Lua 5.4, libsodium |
| Núcleo compartilhado | C++ (`/core`): movimento, colisão e constantes do protocolo. Compila no servidor e para WebAssembly no cliente |
| Cliente | TypeScript + Vite, renderer WebGL2 próprio, WebAudio para música |
| Editor de mapa | TypeScript + Vite, usa o mesmo renderer do cliente |

## Estrutura de pastas

```
/core               núcleo C++ compartilhado (servidor + WASM)
/server             servidor de jogo em C++
  /server/src       código do servidor
  /server/world     map.json (um andar só), spawns.json, npcs/
  /server/items     items.json (catálogo único de itens)
  /server/scripts   Lua: monsters/, npcs/, actions/
  /server/schema.sql
  /server/config.lua
/assets             sprites PNG + catalog.json (outfits, tiles, itens, monstros), música
/client             cliente web responsivo (celular, tablet, desktop)
/mapeditor          editor de mapa + gerenciador de assets no navegador
/tools              geradores de placeholders (sprites, mapa, música)
```

## Mundo

- Tiles de 16×16 px. Área visível de ~16×14 tiles, com escala inteira.
- Um mapa único, sem andares, dividido em chunks de 32×32 tiles. Cada tile tem um chão e uma
  pilha de itens. A colisão vem das flags dos itens (`blocking`) e do chão (`water`, `wall`).
- O servidor só envia os chunks perto do jogador.

## Movimento e combate

- Movimento livre em 8 direções, posições em ponto fixo (1/16 de pixel) para o cálculo ser
  idêntico no servidor (nativo) e no cliente (WASM).
- Servidor com autoridade a 20 ticks/s. O cliente prevê o próprio movimento com o mesmo código
  do núcleo e corrige quando chega o snapshot (reconciliação pelo último input processado).
- Combate em tempo real: golpe de espada com hitbox na frente do personagem, knockback e
  invencibilidade breve. Sem PvP no marco 1. Morreu, volta ao templo da vila sem perder nada.

## Rede e segurança

Referência: forgottenserver (login HTTP na 8080; jogo em TCP 7172 com RSA trocando chaves XTEA,
checksum por sequência, `maxPacketsPerSecond`, `timeBetweenActions`).

Adaptação para o navegador, que só fala WebSocket:

1. `POST /login` (HTTPS) com usuário e senha. A senha fica salva em **Argon2id** (libsodium),
   não em SHA1. A resposta é um token de sessão aleatório de 32 bytes, válido por 60 s e de uso único.
2. O jogo abre `wss://.../ws` e o primeiro pacote é `Hello` com o token e o personagem.
3. **TLS** (WSS/HTTPS) substitui RSA + XTEA. Em produção o TLS termina num proxy reverso
   (Caddy, veja `docker-compose.yml`) e o servidor só escuta em rede interna.
4. Mantido do forgottenserver: número de sequência em cada pacote (rejeita replay e reordenação),
   limite de pacotes por segundo, intervalo mínimo entre ações, tamanho máximo de mensagem,
   limite de conexões por IP e queries preparadas no MySQL.
5. O servidor confere tudo: velocidade, colisão, alcance do golpe e cooldowns. O cliente só envia
   intenção (direção e botões), nunca posição.

Formato das mensagens: binário little-endian, escrito à mão nos dois lados no estilo do
`NetworkMessage`. Os opcodes ficam em `core/include/core/protocol.h` e
`client/src/net/protocol.ts`, e `tools/check-protocol.mjs` confere se os dois batem.

## Dados e scripts

- Dados em JSON (fáceis de editar no editor web): `items.json`, `map.json`, `spawns.json`,
  `npcs/*.json`, `assets/catalog.json`.
- Comportamento em Lua: IA dos monstros em `scripts/monsters`, NPCs em `scripts/npcs`
  (marco 2), uso de itens em `scripts/actions` (marco 2).

## Assets

PNG + `assets/catalog.json` com IDs (papel do .dat/.spr do ObjectBuilder, mas legível).
Outfits têm 4 direções × 3 animações (parado, andando, atacando), sem troca de cor.
Música: chiptune original num formato tracker em JSON, tocado pelo WebAudio.

## Marco 1

Login, andar no mapa placeholder (256×256 tiles: vila, campos, floresta, caverna), ver outros
jogadores, trocar de outfit, monstros com respawn e IA simples, e combate de espada.

Marco 2: NPCs com diálogo, itens no chão, inventário.
