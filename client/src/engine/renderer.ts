// Renderer WebGL2 enxuto: um sprite batcher com escala inteira para pixel art nítido.
// Usado pelo cliente e pelo editor de mapa.

const VERT = `#version 300 es
in vec2 aPos;
in vec2 aUv;
in vec4 aColor;
uniform vec2 uView;
out vec2 vUv;
out vec4 vColor;
void main() {
  vec2 clip = aPos / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUv = aUv;
  vColor = aColor;
}`;

const FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec4 vColor;
uniform sampler2D uTex;
out vec4 outColor;
void main() {
  vec4 c = texture(uTex, vUv);
  // vColor.a multiplica; vColor.rgb > 0 mistura uma cor sólida (flash de dano, seleção).
  outColor = vec4(mix(c.rgb, vColor.rgb, step(0.001, vColor.r + vColor.g + vColor.b) * 0.7), c.a * vColor.a);
  if (outColor.a < 0.01) discard;
}`;

const FLOATS_PER_VERTEX = 8;
const MAX_SPRITES = 8192;

export interface Texture { tex: WebGLTexture; w: number; h: number }

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private buffer: WebGLBuffer;
  private data = new Float32Array(MAX_SPRITES * 6 * FLOATS_PER_VERTEX);
  private count = 0;
  private current: Texture | null = null;
  private uView: WebGLUniformLocation;
  private white: Texture;
  scale = 1;
  width = 0;  // em pixels de jogo (já divididos pela escala)
  height = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL2 não suportado neste navegador.');
    this.gl = gl;
    this.program = this.link(VERT, FRAG);
    this.uView = gl.getUniformLocation(this.program, 'uView')!;
    this.buffer = gl.createBuffer()!;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const stride = FLOATS_PER_VERTEX * 4;
    const attr = (name: string, size: number, offset: number) => {
      const loc = gl.getAttribLocation(this.program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset * 4);
    };
    attr('aPos', 2, 0);
    attr('aUv', 2, 2);
    attr('aColor', 4, 4);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const px = document.createElement('canvas');
    px.width = px.height = 1;
    const ctx = px.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1, 1);
    this.white = this.texture(px);
  }

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  texture(source: TexImageSource & { width: number; height: number }): Texture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex, w: source.width, h: source.height };
  }

  // Ajusta o canvas aos pixels reais da tela. A escala é inteira e escolhida para o lado
  // menor da tela mostrar pelo menos `minTiles` tiles (16 px cada).
  resize(minTiles = 12, fixedScale?: number) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.scale = fixedScale ?? Math.max(1, Math.floor(Math.min(w, h) / (minTiles * 16)));
    this.width = w / this.scale;
    this.height = h / this.scale;
  }

  begin(clear: [number, number, number] = [0.05, 0.05, 0.08]) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform2f(this.uView, this.canvas.width, this.canvas.height);
    this.count = 0;
    this.current = null;
  }

  // Desenha um recorte (sx, sy, sw, sh) da textura em (dx, dy) em pixels de jogo.
  draw(t: Texture, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number,
       opts?: { alpha?: number; tint?: [number, number, number]; dw?: number; dh?: number }) {
    if (this.current !== t || this.count >= MAX_SPRITES) this.flush(t);
    const s = this.scale;
    const x0 = Math.round(dx * s), y0 = Math.round(dy * s);
    const x1 = x0 + (opts?.dw ?? sw) * s, y1 = y0 + (opts?.dh ?? sh) * s;
    const u0 = sx / t.w, v0 = sy / t.h, u1 = (sx + sw) / t.w, v1 = (sy + sh) / t.h;
    const a = opts?.alpha ?? 1;
    const [r, g, b] = opts?.tint ?? [0, 0, 0];
    const d = this.data;
    let o = this.count * 6 * FLOATS_PER_VERTEX;
    const v = (x: number, y: number, u: number, vv: number) => {
      d[o++] = x; d[o++] = y; d[o++] = u; d[o++] = vv; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    };
    v(x0, y0, u0, v0); v(x1, y0, u1, v0); v(x0, y1, u0, v1);
    v(x0, y1, u0, v1); v(x1, y0, u1, v0); v(x1, y1, u1, v1);
    this.count++;
  }

  rect(x: number, y: number, w: number, h: number, color: [number, number, number], alpha = 1) {
    this.draw(this.white, 0, 0, 1, 1, x, y, { alpha, tint: color, dw: w, dh: h });
  }

  flush(next: Texture | null = null) {
    const gl = this.gl;
    if (this.count > 0 && this.current) {
      gl.bindTexture(gl.TEXTURE_2D, this.current.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * 6 * FLOATS_PER_VERTEX));
      gl.drawArrays(gl.TRIANGLES, 0, this.count * 6);
    }
    this.count = 0;
    this.current = next;
  }

  end() { this.flush(); }
}
