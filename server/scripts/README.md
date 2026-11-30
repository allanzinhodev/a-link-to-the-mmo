# Scripts Lua

- `monsters/`: IA dos monstros. Cada arquivo retorna uma tabela com `onThink(monster, memory)`,
  chamada 20 vezes por segundo. `memory` é uma tabela própria de cada monstro.
- `npcs/`: comportamento dos NPCs (marco 2).
- `actions/`: uso de itens (marco 2).

API disponível para criaturas:

| Método | Retorno |
|---|---|
| `c:id()` | id da criatura |
| `c:position()` | x, y em pixels |
| `c:home()` | x, y em pixels do ponto onde o monstro nasceu |
| `c:health()` | vida, vida máxima |
| `c:sight()` | alcance de visão em pixels |
| `c:nearestPlayer(alcance)` | jogador mais próximo ou `nil` |
| `c:walk(dx, dy)` | anda neste tick (dx, dy em -1, 0, 1) |
| `c:say(texto)` | fala no chat local |
| `random(a, b)` | inteiro aleatório entre a e b |

Os scripts rodam sem `io`, `os`, `require` e `load`.
