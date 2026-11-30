import createCore from '../wasm/core.mjs';

// Núcleo C++ compilado para WebAssembly (core/build-wasm.sh). A predição do cliente usa
// exatamente o mesmo código de movimento e colisão do servidor.
interface CoreModule {
  _core_grid_resize(w: number, h: number): void;
  _core_grid_set(x: number, y: number, solid: number): void;
  _core_step(x: number, y: number, dir: number, dx: number, dy: number, speed: number): number;
  HEAP32: Int32Array;
}

export interface Body { x: number; y: number; dir: number }

export class Core {
  private constructor(private m: CoreModule) {}

  static async load(): Promise<Core> {
    return new Core((await createCore()) as CoreModule);
  }

  // Tudo começa sólido: tiles que ainda não chegaram do servidor bloqueiam a predição.
  resize(w: number, h: number) {
    this.m._core_grid_resize(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.m._core_grid_set(x, y, 1);
  }

  setSolid(x: number, y: number, solid: boolean) { this.m._core_grid_set(x, y, solid ? 1 : 0); }

  step(b: Body, dx: number, dy: number, speed: number): Body {
    const ptr = this.m._core_step(b.x, b.y, b.dir, dx, dy, speed) >> 2;
    const h = this.m.HEAP32;
    return { x: h[ptr], y: h[ptr + 1], dir: h[ptr + 2] };
  }
}
