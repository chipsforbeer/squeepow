// All sound is synthesized: no samples, no shame.
export class Audio {
  constructor(save) {
    this.save = save;
    this.ctx = null;
    this.musicOn = false;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = 0.7; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = 0.16; this.mus.connect(this.master);
    // noise buffer
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const ch = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    // continuous squelch voice
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.sqF = c.createBiquadFilter(); this.sqF.type = 'bandpass'; this.sqF.frequency.value = 300; this.sqF.Q.value = 6;
    this.sqG = c.createGain(); this.sqG.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.value = 9;
    const lfoG = c.createGain(); lfoG.gain.value = 120;
    lfo.connect(lfoG); lfoG.connect(this.sqF.frequency); lfo.start();
    src.connect(this.sqF); this.sqF.connect(this.sqG); this.sqG.connect(this.sfx); src.start();
    this.applySettings();
  }

  applySettings() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.save.data.sound ? 1 : 0, t, 0.02);
    this.mus.gain.setTargetAtTime(this.save.data.music ? 0.14 : 0, t, 0.05);
  }

  get ok() { return this.ctx && this.save.data.sound; }

  squelch(S, P, over) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const amt = Math.min(1, S * P * 2.2);
    this.sqG.gain.setTargetAtTime(amt * 0.35 + over * 0.2, t, 0.05);
    this.sqF.frequency.setTargetAtTime(180 + P * 500 + over * 900, t, 0.05);
  }

  env(node, t, a, d, peak = 1) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(freq, dur, type = 'square', vol = 0.2, when = 0, slide = 0) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    this.env(g, t, 0.005, dur, vol);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }

  burst(dur, freq, q = 1, vol = 0.4, when = 0, sweep = 0.3, type = 'lowpass') {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = c.createGain(); this.env(g, t, 0.003, dur, vol);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  pop(size = 1) {
    this.burst(0.08, 4000, 1, 0.6);                       // the snap
    this.tone(500 / Math.sqrt(size), 0.18, 'sine', 0.5, 0, 0.3); // the bloop
    this.burst(0.35 * size, 1800, 3, 0.35, 0.04, 0.15);  // the splat
    this.tone(90, 0.12, 'triangle', 0.4, 0, 0.5);
  }
  plug() { this.tone(900, 0.06, 'square', 0.15, 0, 0.5); this.burst(0.1, 2500, 2, 0.3); }
  splat() { this.burst(0.12, 1200, 2, 0.18, 0, 0.3); }
  ouch() {
    // tiny formant "OW"
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(190, t + 0.3);
    const g = c.createGain(); this.env(g, t, 0.02, 0.3, 0.25);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 8;
    f1.frequency.setValueAtTime(800, t); f1.frequency.linearRampToValueAtTime(350, t + 0.3);
    o.connect(f1); f1.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.4);
  }
  knock() { [0, 0.18, 0.36].forEach((w) => { this.tone(70, 0.1, 'sine', 0.8, w, 0.6); this.burst(0.05, 600, 1, 0.4, w); }); }
  tick() { this.tone(1400, 0.03, 'square', 0.06); }
  click() { this.tone(880, 0.05, 'square', 0.12, 0, 1.5); }
  chamber() { this.tone(200, 0.3, 'sawtooth', 0.25, 0, 0.4); this.burst(0.4, 900, 2, 0.4, 0.05, 0.2); }
  win() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'square', 0.14, i * 0.09)); }
  lose() { [392, 370, 349, 262].forEach((f, i) => this.tone(f, i === 3 ? 0.6 : 0.25, 'triangle', 0.25, i * 0.28, i === 3 ? 0.7 : 1)); }
  star(i) { this.tone(880 * Math.pow(1.26, i), 0.2, 'square', 0.14, 0, 1.01); this.tone(1320 * Math.pow(1.26, i), 0.25, 'triangle', 0.1, 0.05); }

  // Bathroom-elevator chiptune muzak
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const c = this.ctx;
    const bass = [0, 0, 5, 5, 7, 7, 3, 5];
    const mel = [12, 15, 19, 17, 15, 12, 10, 12, 15, 17, 19, 22, 19, 17, 15, null];
    const root = 110, step = 0.2;
    let i = 0;
    let next = c.currentTime + 0.1;
    const play = (f, t, d, type, v) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + d + 0.02);
    };
    this._mt = setInterval(() => {
      while (next < c.currentTime + 0.3) {
        const b = bass[Math.floor(i / 4) % bass.length];
        if (i % 2 === 0) play(root * Math.pow(2, b / 12), next, step * 1.8, 'triangle', 0.5);
        const m = mel[i % mel.length];
        if (m !== null && i % 1 === 0) play(root * 2 * Math.pow(2, (m + b) / 12), next, step * 0.9, 'square', 0.12);
        next += step; i++;
      }
    }, 80);
  }
  stopMusic() { clearInterval(this._mt); this.musicOn = false; }
}
