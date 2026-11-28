import { ZIT_TYPES, tuneDef, makeZit, stepZit, cleanliness, requirements } from './zits.js';
import { levelDef, stars } from './levels.js';

function place(types, mode, aspect) {
  const defs = types.map((t) => ZIT_TYPES[t]);
  if (mode === 'section') {
    const gaps = defs.map((d) => d.radius * 2.2 + 0.6);
    const total = gaps.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    return gaps.map((g) => { const c = x + g / 2; x += g; return [c, 0]; });
  }
  const n = types.length;
  const a = Math.min(1.8, Math.max(0.55, aspect));
  const spread = 0.8 + 0.85 * Math.sqrt(Math.max(0, n - 1));
  const hx = spread * Math.sqrt(a) * (mode === 'perspective' ? 1.5 : 1);
  const hz = (spread / Math.sqrt(a)) * (mode === 'perspective' ? 0.6 : 1);
  const pts = [];
  defs.forEach((d, i) => {
    if (types[i] === 'boss' || n === 1) { pts.push([0, 0]); return; }
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 60; k++) {
      const c = [(Math.random() * 2 - 1) * hx, (Math.random() * 2 - 1) * hz];
      let score = 9;
      pts.forEach((q, j) => { score = Math.min(score, Math.hypot(c[0] - q[0], c[1] - q[1]) - (d.radius + defs[j].radius + 0.9)); });
      score -= Math.hypot(c[0] / hx, c[1] / hz) * 0.2; // gently prefer the middle
      if (score > bestScore) { bestScore = score; best = c; }
    }
    pts.push(best);
  });
  return pts;
}

export class Game {
  constructor(world, input, audio, save, ui) {
    Object.assign(this, { world, input, audio, save, ui });
    this.state = 'idle';
    this.flash = 0; this.pain = 0;
  }

  load(n, aspect) {
    const L = levelDef(n);
    this.level = L;
    const pts = place(L.zits, L.view, aspect);
    this.zits = L.zits.map((t, i) => makeZit(tuneDef(t, n), pts[i][0], pts[i][1]));
    this.time = L.time; this.timeLimit = L.time;
    this.pain = 0; this.maxPain = 0;
    this.score = 0; this.combo = 0; this.lastPop = -99; this.clock = 0;
    this.target = null; this.locked = false;
    this.freeze = 0; this.endTimer = 0; this.knocks = 0;
    this.ouchCd = 0; this.mlTotal = 0; this.popLog = [];
    this.flash = 0;
    this.world.setLevel({ mode: L.view, zits: this.zits, skin: L.world.skin, rainbow: this.save.data.rainbow, gore: this.save.data.gore });
    this.input.reset();
    this.state = 'intro';
    return L;
  }

  begin() { this.state = 'playing'; this.input.reset(); }

  // Pick (or keep) the zit being worked on.
  aim(w, h) {
    const inp = this.input;
    const busy = inp.S > 0.05 || inp.P > 0.05 || inp.pressing;
    if (this.target && this.target.popped) { this.target = null; this.locked = false; }
    if (!busy) this.locked = false;
    if (!this.locked) {
      this.target = this.world.pick(inp.x, inp.y, w, h);
      if (busy && this.target) this.locked = true;
    }
    const s = this.target && this.world.zitScreen(this.target, w, h);
    if (s) inp.dragScale = Math.max(70, Math.min(260, s.r * 2.4));
    return s;
  }

  update(dt, w, h) {
    const inp = this.input;
    if (this.state !== 'playing' && this.state !== 'ending') return null;
    this.clock += dt;
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.freeze > 0) { this.freeze -= dt; return { frozen: true }; }
    if (this.state === 'ending') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish(true);
      return null;
    }
    this.time -= dt;
    if (this.time <= 10 && this.knocks === 0) { this.knocks = 1; this.audio.knock(); this.ui.shout('MOM: "Are you okay in there?"'); }
    if (this.time <= 4 && this.knocks === 1) { this.knocks = 2; this.audio.knock(); this.ui.shout('MOM: "I\'M COMING IN!"'); }
    if (this.time <= 0) { this.time = 0; return this.lose('mom'); }

    const s = this.aim(w, h);
    let res = null;
    for (const z of this.zits) {
      if (z.popped) { z.popT += dt; continue; }
      if (z === this.target) res = stepZit(z, inp.S, inp.P, dt);
      else stepZit(z, 0, 0, dt);
    }
    if (res) {
      this.pain += res.pain * dt;
      if (res.over > 0.06 && this.ouchCd <= 0) { this.audio.ouch(); this.ouchCd = 0.9; this.ui.ouch(res.over); }
      if (res.event === 'pop') this.onPop(this.target, s);
      if (res.event === 'chamber') { this.audio.chamber(); this.world.shake = 1; this.ui.shout(`IT HAS ANOTHER CHAMBER!? EASE OFF, RE-GRIP (${this.target.chamber + 1}/${this.target.chambers})`); this.flash = 0.6; }
    }
    this.ouchCd -= dt;
    if (!res || res.over <= 0) this.pain = Math.max(0, this.pain - dt * (inp.pressing || inp.S > 0.05 ? 0.07 : 0.16));
    this.maxPain = Math.max(this.maxPain, this.pain);
    if (this.pain >= 1) return this.lose('faint');
    this.audio.squelch(this.target ? inp.S : 0, this.target ? inp.P : 0, res ? res.over : 0);
    return { res, screen: s };
  }

  onPop(z, s) {
    const clean = cleanliness(z);
    if (this.clock - this.lastPop < 3) this.combo++; else this.combo = 1;
    this.lastPop = this.clock;
    const mult = 1 + (this.combo - 1) * 0.5;
    const pts = Math.round(z.def.points * (1 + clean * 0.5) * mult);
    this.score += pts;
    const ml = z.def.spray * 0.12 * (0.8 + Math.random() * 0.4);
    this.mlTotal += ml;
    this.popLog.push({ name: z.def.name, pts, clean });
    this.world.emitPop(z, clean);
    if (z.def.plug) this.audio.plug(); else this.audio.pop(z.def.spray);
    this.freeze = 0.07 + z.def.spray * 0.02;
    this.flash = 0.35;
    if (navigator.vibrate) try { navigator.vibrate(z.def.spray > 1 ? [30, 20, 60] : 25); } catch {}
    this.ui.popText(s, pts, clean, this.combo, z);
    this.save.data.totals.pops++;
    this.save.data.totals.ml += ml;
    this.save.write();
    this.input.reset();
    this.locked = false;
    if (this.zits.every((q) => q.popped)) { this.state = 'ending'; this.endTimer = 1.4; this.audio.squelch(0, 0, 0); }
  }

  lose(reason) {
    this.state = 'over';
    this.audio.squelch(0, 0, 0);
    const t = this.save.data.totals;
    t.fails++; if (reason === 'faint') t.faints++; if (reason === 'mom') t.moms++;
    this.save.write();
    this.audio.lose();
    this.ui.result({ won: false, reason, level: this.level, score: this.score, popped: this.zits.filter((z) => z.popped).length, total: this.zits.length });
    return null;
  }

  finish() {
    this.state = 'over';
    const L = this.level;
    const timeFrac = this.time / this.timeLimit;
    const n = this.zits.length;
    const timeBonus = Math.round(this.time * 6 * Math.sqrt(n));
    const painBonus = Math.round((1 - this.maxPain) * 120 * n);
    const total = this.score + timeBonus + painBonus;
    const res = { won: true, level: L, score: this.score, timeBonus, painBonus, total, timeFrac, maxPain: this.maxPain, ml: this.mlTotal, pops: this.popLog };
    res.stars = stars(res);
    const d = this.save.data;
    const prev = d.stars[L.n] || 0;
    res.newBest = total > (d.best[L.n] || 0);
    d.stars[L.n] = Math.max(prev, res.stars);
    d.best[L.n] = Math.max(d.best[L.n] || 0, total);
    d.unlocked = Math.max(d.unlocked, L.n + 1);
    this.save.write();
    this.audio.win();
    this.ui.result(res);
  }

  hud() {
    const z = this.target;
    return {
      S: this.input.S, P: this.input.P, pain: this.pain,
      time: this.time, timeLimit: this.timeLimit, score: this.score,
      left: this.zits.filter((q) => !q.popped).length, total: this.zits.length,
      target: z, req: z ? requirements(z) : null,
    };
  }
}
