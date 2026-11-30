// Toca as músicas chiptune (assets/music/*.json) com o WebAudio, agendando as notas à frente.
interface Channel { name: string; wave: 'square' | 'triangle' | 'noise'; duty?: number; volume: number; notes: [number, number | string, number][] }
interface Song { id: string; name: string; bpm: number; stepsPerBeat: number; length: number; channels: Channel[] }

export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private songs = new Map<string, Song>();
  private current: Song | null = null;
  private startTime = 0;
  private scheduledUntil = 0; // em steps absolutos
  private timer = 0;
  private noise!: AudioBuffer;
  private waves = new Map<number, PeriodicWave>();
  muted = false;

  // Precisa de um gesto do usuário (política de autoplay dos navegadores).
  async unlock() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const index = await (await fetch('/assets/music/index.json')).json();
    for (const id of index.songs as string[]) this.songs.set(id, await (await fetch(`/assets/music/${id}.json`)).json());
    this.timer = window.setInterval(() => this.schedule(), 100);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  play(id: string) {
    if (!this.ctx || this.current?.id === id) return;
    const song = this.songs.get(id);
    if (!song) return;
    this.current = song;
    this.startTime = this.ctx.currentTime + 0.1;
    this.scheduledUntil = 0;
  }

  stop() {
    clearInterval(this.timer);
    this.ctx?.close();
    this.ctx = null;
  }

  private pulse(duty: number): PeriodicWave {
    const key = Math.round(duty * 100);
    let w = this.waves.get(key);
    if (!w) {
      const n = 32, real = new Float32Array(n), imag = new Float32Array(n);
      for (let k = 1; k < n; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      w = this.ctx!.createPeriodicWave(real, imag);
      this.waves.set(key, w);
    }
    return w;
  }

  private schedule() {
    const ctx = this.ctx, song = this.current;
    if (!ctx || !song) return;
    const stepDur = 60 / song.bpm / song.stepsPerBeat;
    const horizon = Math.floor((ctx.currentTime + 0.3 - this.startTime) / stepDur);
    for (let step = this.scheduledUntil; step < horizon; step++) {
      const local = step % song.length;
      const t = this.startTime + step * stepDur;
      for (const ch of song.channels)
        for (const [s, note, len] of ch.notes) if (s === local) this.voice(ch, note, t, len * stepDur);
    }
    this.scheduledUntil = Math.max(this.scheduledUntil, horizon);
  }

  private voice(ch: Channel, note: number | string, t: number, dur: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.connect(this.master);
    if (ch.wave === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = note === 'kick' ? 'lowpass' : note === 'snare' ? 'bandpass' : 'highpass';
      f.frequency.value = note === 'kick' ? 180 : note === 'snare' ? 1800 : 7000;
      src.connect(f).connect(g);
      const len = note === 'hat' ? 0.03 : note === 'kick' ? 0.12 : 0.09;
      g.gain.setValueAtTime(ch.volume * (note === 'kick' ? 2.5 : 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.start(t);
      src.stop(t + len + 0.01);
      return;
    }
    const osc = ctx.createOscillator();
    if (ch.wave === 'square') osc.setPeriodicWave(this.pulse(ch.duty ?? 0.5));
    else osc.type = 'triangle';
    osc.frequency.value = 440 * Math.pow(2, ((note as number) - 69) / 12);
    osc.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(ch.volume, t + 0.005);
    g.gain.setValueAtTime(ch.volume, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur * 0.95);
    osc.start(t);
    osc.stop(t + dur);
  }
}
