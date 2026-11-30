// Entrada unificada: teclado, gamepad e controles de toque (joystick virtual + botões).
export interface InputState { dx: number; dy: number; attack: boolean }

export class InputManager {
  private keys = new Set<string>();
  private attackQueued = false;
  private touch = { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
  enabled = true;

  constructor(stick: HTMLElement, private knob: HTMLElement, attackButton: HTMLElement) {
    window.addEventListener('keydown', e => {
      if (!this.enabled || (e.target as HTMLElement).tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'KeyJ') { this.attackQueued = true; e.preventDefault(); }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // Joystick dinâmico: aparece onde o dedo toca na metade esquerda da tela.
    const zone = stick.parentElement!;
    zone.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || this.touch.active) return;
      this.touch = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 };
      zone.setPointerCapture(e.pointerId);
      stick.style.left = `${e.clientX}px`;
      stick.style.top = `${e.clientY}px`;
      stick.classList.add('visible');
      this.moveKnob(0, 0);
    });
    zone.addEventListener('pointermove', e => {
      if (!this.touch.active || e.pointerId !== this.touch.id) return;
      let mx = e.clientX - this.touch.ox, my = e.clientY - this.touch.oy;
      const len = Math.hypot(mx, my), max = 48;
      if (len > max) { mx = (mx / len) * max; my = (my / len) * max; }
      this.moveKnob(mx, my);
      // 8 direções com zona morta.
      const dead = 14;
      if (len < dead) { this.touch.dx = this.touch.dy = 0; return; }
      const angle = Math.atan2(my, mx);
      const octant = Math.round(angle / (Math.PI / 4));
      const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      [this.touch.dx, this.touch.dy] = dirs[(octant + 8) % 8];
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.touch.id) return;
      this.touch.active = false;
      this.touch.dx = this.touch.dy = 0;
      stick.classList.remove('visible');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    attackButton.addEventListener('pointerdown', e => { e.preventDefault(); this.attackQueued = true; navigator.vibrate?.(15); });
  }

  private moveKnob(x: number, y: number) { this.knob.style.transform = `translate(${x}px, ${y}px)`; }

  read(): InputState {
    let dx = 0, dy = 0, attack = this.attackQueued;
    this.attackQueued = false;
    if (!this.enabled) return { dx: 0, dy: 0, attack: false };
    const k = this.keys;
    if (k.has('ArrowLeft') || k.has('KeyA')) dx -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) dx += 1;
    if (k.has('ArrowUp') || k.has('KeyW')) dy -= 1;
    if (k.has('ArrowDown') || k.has('KeyS')) dy += 1;
    if (this.touch.active) { dx = this.touch.dx; dy = this.touch.dy; }

    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.4) dx = Math.sign(ax);
      if (Math.abs(ay) > 0.4) dy = Math.sign(ay);
      if (pad.buttons[14]?.pressed) dx = -1;
      if (pad.buttons[15]?.pressed) dx = 1;
      if (pad.buttons[12]?.pressed) dy = -1;
      if (pad.buttons[13]?.pressed) dy = 1;
      if (pad.buttons[0]?.pressed || pad.buttons[2]?.pressed) attack = true;
    }
    return { dx: Math.sign(dx), dy: Math.sign(dy), attack };
  }
}
