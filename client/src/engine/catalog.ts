// Catálogo de assets (assets/catalog.json) e carregamento das spritesheets.
// ox/oy deslocam o desenho em relação ao tile (objetos maiores que 16x16, como casas e árvores).
// editorOnly: marcador invisível no jogo (ex.: bloqueio de colisão em volta de uma casa).
export interface SpriteRect {
  name: string; sheet: string; x: number; y: number; w: number; h: number;
  solid?: boolean; ox?: number; oy?: number; editorOnly?: boolean;
}
export interface CreatureDef {
  name: string; kind: 'outfit' | 'monster' | 'npc'; sheet: string; x: number; y: number;
  frameW: number; frameH: number; animations: Record<string, number[]>; directions: string[];
}
export interface Catalog {
  version: number;
  tileSize: number;
  sheets: Record<string, string>;
  tiles: Record<string, SpriteRect>;
  items: Record<string, SpriteRect>;
  creatures: Record<string, CreatureDef>;
  effects: Record<string, SpriteRect & { perDirection?: boolean }>;
}

export async function loadCatalog(base = '/assets/'): Promise<{ catalog: Catalog; images: Record<string, HTMLImageElement> }> {
  const catalog: Catalog = await (await fetch(base + 'catalog.json', { cache: 'no-cache' })).json();
  const images: Record<string, HTMLImageElement> = {};
  await Promise.all(Object.entries(catalog.sheets).map(([key, path]) => new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => { images[key] = img; resolve(); };
    img.onerror = () => reject(new Error('não carregou ' + path));
    img.src = base + path + '?v=' + Date.now();
  })));
  return { catalog, images };
}
