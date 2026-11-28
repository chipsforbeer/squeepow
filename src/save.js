const KEY = 'squeepow_v1';

const DEFAULTS = {
  unlocked: 1,
  stars: {},       // level -> best stars
  best: {},        // level -> best score
  forceMax3: 2.9,
  curve: 0,        // push curve: 0 gentle, 1 normal, 2 snappy
  sound: true,
  music: true,
  gore: 1,         // 0 clinical, 1 gross, 2 unhinged
  rainbow: false,
  chunky: true,
  totals: { pops: 0, ml: 0, fails: 0, faints: 0, moms: 0 },
  seenHelp: false,
};

export class Save {
  constructor() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
    this.data = { ...DEFAULTS, ...d, totals: { ...DEFAULTS.totals, ...(d.totals || {}) } };
  }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} }
  set(k, v) { this.data[k] = v; this.write(); }
  totalStars() { return Object.values(this.data.stars).reduce((a, b) => a + b, 0); }
  reset() { const keep = { forceMax3: this.data.forceMax3, curve: this.data.curve, sound: this.data.sound, music: this.data.music }; this.data = { ...DEFAULTS, ...keep, stars: {}, best: {}, totals: { ...DEFAULTS.totals } }; this.write(); }
}
