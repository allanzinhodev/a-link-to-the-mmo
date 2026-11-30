#!/usr/bin/env python3
"""Recorta o pacote CC0 "Zelda-like tilesets and sprites" (ArMM1998) para o formato do jogo.

Roda depois de tools/gen-assets.mjs: substitui tiles e itens do catálogo pelos do pacote,
põe o herói como outfit 1, o aldeão como NPC e adiciona o monstro Tronco.
Uso: python3 tools/import_armm1998.py   (precisa de Pillow: pip install pillow)
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets/thirdparty/armm1998-zelda-like"
OUT = ROOT / "assets/sprites"
T = 16

def load(name):
    return Image.open(SRC / name).convert("RGBA")

over, cave, objects = load("Overworld.png"), load("cave.png"), load("objects.png")

def cut(img, col, row, w=1, h=1):
    return img.crop((col * T, row * T, (col + w) * T, (row + h) * T))

# ---------- Chão: mesmos ids do mapa, nova arte ----------
grass = cut(over, 0, 0)
flowers = grass.copy()
flowers.alpha_composite(cut(over, 0, 8))
TILES = [
    (1, "Grama", grass, False),
    (2, "Grama florida", flowers, False),
    (3, "Terra", cut(over, 2, 32), False),
    (4, "Areia", cut(over, 1, 4), False),
    (5, "Água", cut(over, 4, 4), True),
    (6, "Piso de pedra", cut(over, 23, 1), False),
    (7, "Chão de caverna", cut(cave, 7, 3), False),
    (8, "Parede de caverna", cut(cave, 2, 4), True),
    (9, "Calçada", cut(over, 13, 16), False),
]
tiles_img = Image.new("RGBA", (len(TILES) * T, T))
for i, (_, _, im, _) in enumerate(TILES):
    tiles_img.paste(im, (i * T, 0))
tiles_img.save(OUT / "tiles.png")

# ---------- Itens: (id, nome, recorte, ox, oy, bloqueia, só no editor) ----------
# ox/oy deslocam o desenho em relação ao tile, para objetos maiores que 16x16.
blocker = Image.new("RGBA", (T, T), (0, 0, 0, 0))
ITEMS = [
    (100, "Árvore", cut(over, 5, 16, 2, 2), -8, -16, True, False),
    (101, "Arbusto", cut(over, 2, 14), 0, 0, True, False),
    (102, "Pedra", cut(over, 7, 5), 0, 0, True, False),
    (103, "Cerca", cut(over, 3, 17), 0, 0, True, False),
    (104, "Parede de madeira", cut(over, 12, 3), 0, 0, True, False),
    (105, "Telhado", cut(over, 8, 1), 0, 0, True, False),
    (106, "Porta", cut(over, 25, 7, 1, 2), 0, -16, False, False),
    (107, "Placa", cut(over, 34, 2), 0, 0, True, False),
    (108, "Baú", cut(objects, 0, 0), 0, 0, True, False),
    (109, "Fonte", cut(over, 22, 9, 3, 3), -16, -32, True, False),
    (110, "Entrada de caverna", cut(over, 7, 12), 0, 0, False, False),
    (111, "Casa", cut(over, 6, 0, 5, 5), 0, -64, True, False),
    (112, "Bloqueio", blocker, 0, 0, True, True),
]
width = sum(im.width for _, _, im, *_ in ITEMS)
items_img = Image.new("RGBA", (width, max(im.height for _, _, im, *_ in ITEMS)))
x = 0
items_cat = {}
for id_, name, im, ox, oy, blocking, editor_only in ITEMS:
    items_img.paste(im, (x, 0))
    entry = {"name": name, "sheet": "items", "x": x, "y": 0, "w": im.width, "h": im.height}
    if ox or oy:
        entry.update(ox=ox, oy=oy)
    if editor_only:
        entry["editorOnly"] = True
    items_cat[str(id_)] = entry
    x += im.width
items_img.save(OUT / "items.png")

# ---------- Criaturas no formato do jogo ----------
# Colunas: quadros de andar e de ataque. Linhas: sul, oeste, norte, leste.
def creature_sheet(name, frames_by_dir, fw, fh):
    cols = max(len(f) for f in frames_by_dir)
    sheet = Image.new("RGBA", (cols * fw, 4 * fh))
    for row, frames in enumerate(frames_by_dir):
        for col, im in enumerate(frames):
            sheet.paste(im, (col * fw + (fw - im.width) // 2, row * fh + (fh - im.height)))
    sheet.save(OUT / f"{name}.png")

char = load("character.png")
# No pacote: andar em 16x32 com linhas baixo, direita, cima, esquerda;
# ataque em 32x32 com linhas baixo, cima, direita, esquerda.
walk_row = {"S": 0, "E": 1, "N": 2, "W": 3}
atk_row = {"S": 0, "N": 1, "E": 2, "W": 3}
hero = []
for d in "SWNE":
    walk = [char.crop((c * 16, walk_row[d] * 32, c * 16 + 16, walk_row[d] * 32 + 32)) for c in range(4)]
    atk = [char.crop((c * 32, 128 + atk_row[d] * 32, c * 32 + 32, 160 + atk_row[d] * 32)) for c in range(4)]
    hero.append(walk + atk)
creature_sheet("hero", hero, 32, 32)

npc = load("NPC_test.png")
creature_sheet("villager", [[npc.crop((c * 16, walk_row[d] * 32, c * 16 + 16, walk_row[d] * 32 + 32)) for c in range(4)] for d in "SWNE"], 16, 32)

log = load("log.png")
creature_sheet("log", [[log.crop((c * 32, walk_row[d] * 32, c * 32 + 32, walk_row[d] * 32 + 32)) for c in range(4)] for d in "SWNE"], 32, 32)

# ---------- Catálogo e itens do servidor ----------
cat_path = ROOT / "assets/catalog.json"
cat = json.loads(cat_path.read_text(encoding="utf-8"))
cat["sheets"].update(hero="sprites/hero.png", villager="sprites/villager.png", log="sprites/log.png")
cat["tiles"] = {str(i): {"name": n, "sheet": "tiles", "x": k * T, "y": 0, "w": T, "h": T, "solid": s} for k, (i, n, _, s) in enumerate(TILES)}
cat["items"] = items_cat
dirs = ["south", "west", "north", "east"]
cat["creatures"]["1"] = {"name": "Aventureiro", "kind": "outfit", "sheet": "hero", "x": 0, "y": 0, "frameW": 32, "frameH": 32,
                         "animations": {"idle": [0], "walk": [0, 1, 2, 3], "attack": [4, 5, 6, 7]}, "directions": dirs}
cat["creatures"]["300"] = {"name": "Ancião", "kind": "npc", "sheet": "villager", "x": 0, "y": 0, "frameW": 16, "frameH": 32,
                           "animations": {"idle": [0], "walk": [0, 1, 2, 3], "attack": [0]}, "directions": dirs}
cat["creatures"]["203"] = {"name": "Tronco", "kind": "monster", "sheet": "log", "x": 0, "y": 0, "frameW": 32, "frameH": 32,
                           "animations": {"idle": [0], "walk": [0, 1, 2, 3], "attack": [0]}, "directions": dirs}
cat["creatures"] = dict(sorted(cat["creatures"].items(), key=lambda kv: int(kv[0])))
cat_path.write_text(json.dumps(cat, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

items_path = ROOT / "server/items/items.json"
items_path.write_text(json.dumps({
    "version": 1,
    "ground": [{"id": i, "name": n, "flags": ["blocking"] if s else []} for i, n, _, s in TILES],
    "items": [{"id": i, "name": n, "flags": ["blocking"] if b else []} for i, n, _, _, _, b, _ in ITEMS],
}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("pacote ArMM1998 importado: tiles, itens, herói, aldeão e Tronco")
