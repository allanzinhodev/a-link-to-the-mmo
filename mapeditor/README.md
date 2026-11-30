# Editor de mapa e gerenciador de assets

App web leve (`npm run dev:editor`, abre em http://127.0.0.1:5174) que usa o mesmo renderer
WebGL2 do cliente. Roda só na sua máquina: grava direto em `server/world`, `server/items` e
`assets` por uma API local do Vite que recusa conexões de fora e caminhos fora dessas pastas.

**Aba Mapa**
- Ferramentas: Chão (pincel 1/3/5), Item (empilha), Borracha, Balde, Respawn, NPC, Início, Mover.
- Botão direito, botão do meio ou dois dedos movem a câmera; roda do mouse ou +/− dão zoom.
- Ctrl+Z desfaz, Ctrl+S salva. Depois de salvar, reinicie o servidor.

**Aba Assets** (no lugar de um ObjectBuilder)
- Lista chão, itens e criaturas do `assets/catalog.json` com prévia animada.
- Edita nomes e a flag "bloqueia passagem" (vai para `server/items/items.json`).
- Importa PNG: 16×16 para chão e itens; 64×96 para criaturas (4 frames × 4 direções de 16×24).

O formato salvo é o mesmo que `tools/gen-map.mjs` gera, então os diffs no git ficam legíveis.
Depois de editar no editor, não rode os geradores de novo, senão eles sobrescrevem suas mudanças.
