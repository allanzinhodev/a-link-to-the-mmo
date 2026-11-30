# Assets

Todos os assets aqui são **placeholders originais** gerados pelos scripts em `/tools`:

- `node tools/gen-assets.mjs` gera `sprites/*.png`, `catalog.json` e `server/items/items.json`.
- `node tools/gen-music.mjs` gera `music/*.json` (chiptune em formato tracker, tocado pelo WebAudio).

`catalog.json` faz o papel do .dat/.spr do ObjectBuilder, só que legível:

- `tiles`: chão (16×16). `items`: objetos do mapa (16×16).
- `creatures`: outfits, monstros e NPCs. Cada um ocupa um bloco de 4 colunas
  (parado, passo A, passo B, ataque) × 4 linhas (sul, oeste, norte, leste), frames de 16×24.
  Não há troca de cor: cada outfit é um desenho próprio.

O gerenciador de assets do `/mapeditor` edita esse catálogo.
