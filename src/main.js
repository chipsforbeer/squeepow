import '@fontsource/press-start-2p/400.css';
import '@fontsource/vt323/400.css';
import './style.css';
import { PixelRenderer } from './render/pixel.js';
import { World } from './render/world.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Save } from './save.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { tuneDef, makeZit, stepZit } from './zits.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

class App {
  constructor() {
    this.save = new Save();
    this.audio = new Audio(this.save);
    this.canvas = document.getElementById('gl');
    this.px = new PixelRenderer(this.canvas);
    this.world = new World();
    this.input = new Input(document, this.save);
    this.ui = new UI(this);
    this.game = new Game(this.world, this.input, this.audio, this.save, this.ui);
    this.mode = 'title';
    this.touch = matchMedia('(hover: none)').matches || navigator.maxTouchPoints > 0 && !/Mac/.test(navigator.platform);
    this.input.touchDevice = this.touch;
    this.isMac = /Mac/.test(navigator.platform) && navigator.maxTouchPoints === 0;
    this.isSafari = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox|CriOS|FxiOS/.test(navigator.userAgent);
    this.world.onSplat = (u, v, s, c) => { if (this.save.data.gore > 0) { this.ui.splat(u, v, s, c); this.audio.splat(); } };
    this.input.onPress = () => this.audio.unlock();
    addEventListener('resize', () => this.resize());
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.mode === 'play') this.pause(); else if (this.mode === 'paused') this.resume(); }
      if (e.code === 'Enter' && this.mode === 'intro') this.begin();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(); });
    document.addEventListener('pointerdown', () => { this.audio.unlock(); if (this.save.data.music) this.audio.startMusic(); }, { once: true });
    this.resize();
    this.toTitle();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    this.px.setSize(w, h, this.save.data.chunky);
    this.world.setAspect(w / h);
    this.ui.resizeMirror();
  }

  applySettings() {
    this.audio.applySettings();
    if (this.save.data.music && this.audio.ctx) this.audio.startMusic(); else this.audio.stopMusic();
    this.world.rainbow = this.save.data.rainbow;
    this.world.gore = this.save.data.gore;
    this.resize();
  }

  // ---------- demo zit for title / lab ----------
  demo(kind, opts = {}) {
    const z = makeZit(tuneDef(kind, 1), 0, 0);
    z.angle = 0.3;
    this.demoZit = z;
    this.demoRespawn = 0;
    this.world.setLevel({ mode: opts.mode || 'top', zits: [z], skin: 0xe8b08f, rainbow: this.save.data.rainbow, gore: this.save.data.gore });
  }

  toTitle() {
    this.mode = 'title';
    this.input.active = false;
    this.ui.showHud(false);
    this.demo('pustule');
    this.ui.clearMirror();
    this.ui.title();
  }

  toMap() {
    this.mode = 'map';
    this.input.active = false;
    this.ui.showHud(false);
    if (!this.demoZit) this.demo('pustule');
    this.ui.map();
  }

  play(n) {
    this.ui.clearMirror();
    this.demoZit = null;
    const L = this.game.load(n, innerWidth / innerHeight);
    this.mode = 'intro';
    this.input.active = false;
    this.ui.showHud(false);
    this.ui.intro(L);
  }

  begin() {
    this.mode = 'play';
    this.input.active = true;
    this.game.begin();
    this.ui.showHud(true, this.game.level);
  }

  pause() {
    if (this.mode !== 'play') return;
    this.mode = 'paused';
    this.input.active = false;
    this.audio.squelch(0, 0, 0);
    this.ui.pauseMenu();
  }

  resume() {
    this.mode = 'play';
    this.input.active = true;
    this.input.reset();
    this.ui.showHud(true);
  }

  openLab() {
    this.mode = 'lab';
    this.input.active = true;
    this.input.reset();
    this.ui.showHud(false);
    this.ui.clearMirror();
    this.demo('rookie');
    this.ui.lab();
  }

  closeLab() { this.input.active = false; this.toTitle(); }

  calibrate(set) {
    if (!this.input.forceSeen) { set('NO FORCE SENSOR SEEN — TRY SAFARI'); return; }
    let n = 3;
    this.input.peakForce = 0;
    set('PRESS HARD… 3');
    const iv = setInterval(() => {
      n--;
      if (n > 0) { set(`PRESS HARD… ${n}`); return; }
      clearInterval(iv);
      const peak = this.input.peakForce;
      if (peak < 1.5) { set('CLICK, THEN PRESS DEEPER'); return; }
      this.save.set('forceMax3', Math.max(2.0, Math.min(3.2, peak)));
      set(`SAVED · MAX ${this.save.data.forceMax3.toFixed(2)}`);
    }, 1000);
  }

  // ---------- loop ----------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    const t = now / 1000;
    const w = innerWidth, h = innerHeight;
    this.input.update(dt);
    let st = { target: null, S: 0, P: 0, hover: null };
    let pain = 0, micro = this.world.mode === 'section' ? 1 : 0;

    if (this.mode === 'play') {
      const r = this.game.update(dt, w, h);
      if (r && r.frozen) dt *= 0.05;
      const g = this.game;
      if (g.state === 'over' && this.mode === 'play') { this.mode = 'over'; this.input.active = false; }
      st.target = g.target && !g.target.popped ? g.target : null;
      st.S = this.input.S; st.P = this.input.P;
      st.req = g.target ? g.hud().req : null;
      st.armed = this.input.pressing;
      if (!st.target) st.hover = this.world.groundPoint(this.input.x, this.input.y, w, h);
      pain = g.pain;
      if (this.mode === 'play') this.ui.hudUpdate(g.hud(), r && r.screen, this.input);
    } else if (this.mode === 'over' || this.mode === 'intro' || this.mode === 'paused') {
      pain = this.mode === 'paused' ? this.game.pain : 0;
    } else if (this.demoZit) {
      st = this.runDemo(dt, t, w, h);
      pain = st.pain || 0;
    }
    if (reduced) this.world.shake = 0;
    this.world.update(dt, t, st);
    const u = this.px.uniforms;
    u.pain.value = Math.max(0, (pain - 0.35) / 0.65);
    u.micro.value = micro;
    u.flash.value = reduced ? 0 : this.game.flash * 0.5;
    this.px.render(this.world.scene, this.world.camera, t);
    this.ui.frame(dt);
  }

  // Title: a robot hand squeezes forever. Lab: the player practises for real.
  runDemo(dt, t, w, h) {
    const z = this.demoZit;
    const lab = this.mode === 'lab';
    if (z.popped) {
      z.popT += dt;
      this.demoRespawn -= dt;
      if (this.demoRespawn <= 0) {
        const nz = makeZit(z.def, 0, 0); nz.angle = 0.3 + Math.random();
        this.world.zits[0] = nz; this.world.views[0].z = nz; this.demoZit = nz;
      }
      return { target: null, S: 0, P: 0, hover: null, orbit: !lab };
    }
    let S, P;
    if (lab) {
      S = this.input.S; P = this.input.P;
      this.ui.labUpdate(this.input);
      const s = this.world.zitScreen(z, w, h);
      this.input.dragScale = Math.max(70, s.r * 2.4);
    } else {
      const ph = (t * 0.35) % 1;
      S = Math.min(1, ph * 1.6) * 0.8;
      P = 0.15 + ph * 0.5;
    }
    const r = stepZit(z, S, P, dt);
    this.demoPain = Math.max(0, (this.demoPain || 0) + r.pain * dt - dt * 0.15);
    if (r.event === 'pop') {
      this.world.emitPop(z, 1);
      this.audio.pop(z.def.spray);
      this.demoRespawn = 1.6;
      if (lab) this.input.reset();
    }
    if (lab) this.audio.squelch(S, P, r.over);
    return { target: z, S, P, hover: null, armed: true, orbit: !lab, pain: lab ? this.demoPain : 0 };
  }
}

window.squeepow = new App();
