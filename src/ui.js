import { ZIT_TYPES } from './zits.js';
import { LEVEL_COUNT, WORLDS, levelDef, worldOf } from './levels.js';

const $ = (s, r = document) => r.querySelector(s);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const TIPS = [
  'Gentle at first. Commit at the end.',
  'Keep the pressure needle in the green band: progress without pain.',
  'Pushing past the band is faster. It also makes you cry.',
  'Shy zits retreat if you push too hard. Be a gentleman.',
  'Pop zits back to back for a COMBO multiplier.',
  'Microscope levels let you watch the core rise. Science!',
  'Real dermatologists recommend not doing any of this.',
  'Wash your hands. This is a game, but still.',
  'Ease off to let the pain fade. The zit sinks back a little, though.',
  'Bosses have chambers. Plural.',
];
const REVIEWS = {
  1: ['"Technically popped. Emotionally, not." — Dr. Dermot Pore', '"I have notes. Many notes." — Nurse Ingrid Grown'],
  2: ['"Solid technique. Questionable life choices." — Dr. Sebastian Sebum', '"My mirror has seen worse. Barely." — Dr. Dermot Pore'],
  3: ['"I have never been so disgusted and so proud." — Dr. Sebastian Sebum', '"Textbook extraction. Literally, I put it in a textbook." — Dr. Dermot Pore', '"Ten out of ten. Would scar again." — Nurse Ingrid Grown'],
};
const ICON = { rookie: 'w', blackhead: 'b', pustule: 'y', papule: 'r', ingrown: 'h', shy: 's', cyst: 'c', boss: 'x' };

export function zitIcon(t, big) { return `<span class="zi zi-${ICON[t]}${big ? ' big' : ''}"></span>`; }

function bar(v) {
  const n = Math.max(1, Math.min(5, Math.round(v * 5)));
  return `<span class="seg">${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(5 - n)}</span>`;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.layer = $('#screens');
    this.hud = $('#hud');
    this.fx = $('#fx');
    this.mirror = $('#mirror');
    this.mctx = this.mirror.getContext('2d');
    this.drips = [];
    this.buildHud();
    this.resizeMirror();
  }

  clear() { this.layer.innerHTML = ''; }
  screen(el) { this.clear(); this.layer.appendChild(el); return el; }
  btn(el, sel, fn) { const b = $(sel, el); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); this.app.audio.unlock(); this.app.audio.click(); fn(e); }); }

  // ---------------- title ----------------
  title() {
    const t = this.app.save.data.totals;
    const el = this.screen(h(`
      <div class="modal title-screen">
        <div class="logo"><span class="l1">SQUEE</span><span class="l2">POW!</span></div>
        <div class="tag">The world's first pressure-sensitive<br>dermatological entertainment platform™</div>
        <div class="platform ${this.app.isMac && this.app.isSafari ? 'ok' : 'warn'}">
          <b class="ph">💻 MEANT FOR A MAC LAPTOP + SAFARI</b>
          <span>${this.app.isMac && this.app.isSafari
            ? 'You\'re all set. The Force Touch trackpad reads how hard you squeeze.'
            : this.app.isMac
              ? 'Open this page in <b>Safari</b>. Other browsers hide trackpad pressure, so you get fallback controls.'
              : 'It needs a MacBook Force Touch trackpad in <b>Safari</b>. Fallback controls work here, but it\'s not the real squeeze.'}</span>
        </div>
        <div class="col">
          <button class="big go" id="play">▶ PLAY</button>
          <button id="lab">🔬 SQUEEZE LAB <small>calibrate</small></button>
          <button id="set">⚙ SETTINGS</button>
        </div>
        <div class="lifetime">${t.pops ? `Lifetime: <b>${t.pops}</b> pops · <b>${t.ml.toFixed(2)} mL</b> extracted · <b>${t.faints}</b> faints · mom walked in <b>${t.moms}×</b>` : ''}</div>
        <div class="foot">Built on a physically based sebum model · v0.9.1 (pre-seed)<br>Not medical advice. Please see a dermatologist.</div>
      </div>`));
    this.btn(el, '#play', () => this.app.toMap());
    this.btn(el, '#lab', () => this.app.openLab());
    this.btn(el, '#set', () => this.settings());
  }

  // ---------------- level map ----------------
  map() {
    const d = this.app.save.data;
    const GAP = 92, TOP = 140;
    const nodes = [];
    let html = '';
    let y = TOP;
    for (let n = LEVEL_COUNT; n >= 1; n--) {
      const x = 50 + Math.sin(n * 0.62) * 28;
      nodes.push([x, y]);
      const st = d.stars[n] || 0;
      const locked = n > d.unlocked;
      const boss = n % 10 === 0;
      const cls = ['node', locked ? 'locked' : '', n === d.unlocked ? 'current' : '', boss ? 'boss' : '', st ? 'done' : ''].join(' ');
      html += `<button class="${cls}" data-n="${n}" style="left:${x}%;top:${y}px" ${locked ? 'disabled' : ''}>
        <span class="num">${locked ? '🔒' : boss ? '🌋' : n}</span>
        <span class="st">${[0, 1, 2].map((i) => `<i class="pstar ${i < st ? 'on' : ''}"></i>`).join('')}</span></button>`;
      if ((n - 1) % 20 === 0) {
        const w = worldOf(n);
        y += 70;
        html += `<div class="banner" style="top:${y - 40}px"><b>WORLD ${Math.floor((n - 1) / 20) + 1}</b> ${w.name}<small>${w.sub}</small></div>`;
        y += 30;
      }
      y += GAP;
    }
    const H = y + 60;
    const pts = nodes.map(([x, yy]) => `${x * 3.6},${yy}`).join(' ');
    const el = this.screen(h(`
      <div class="modal map-screen">
        <div class="map-top">
          <button id="back" class="sq">◀</button>
          <div class="map-title">THE FACE <small><i class="pstar"></i> ${this.app.save.totalStars()} / ${LEVEL_COUNT * 3}</small></div>
          <button id="lab" class="sq" title="Squeeze Lab">🔬</button>
        </div>
        <div class="map-scroll"><div class="map-inner" style="height:${H}px">
          <svg class="path" viewBox="0 0 360 ${H}" preserveAspectRatio="none" style="height:${H}px"><polyline points="${pts}"/></svg>
          ${WORLDS.map((w, i) => `<div class="zone" style="top:${0}px;"></div>`).join('')}
          ${html}
        </div></div>
      </div>`));
    this.btn(el, '#back', () => this.app.toTitle());
    this.btn(el, '#lab', () => this.app.openLab());
    el.querySelectorAll('.node').forEach((b) => b.addEventListener('click', () => { this.app.audio.unlock(); this.app.audio.click(); this.app.play(+b.dataset.n); }));
    const cur = $('.node.current', el) || $('.node', el);
    requestAnimationFrame(() => { const sc = $('.map-scroll', el); sc.scrollTop = cur.offsetTop - sc.clientHeight / 2; });
  }

  // ---------------- level intro ----------------
  intro(L) {
    const d = this.app.save.data;
    const counts = {};
    L.zits.forEach((t) => (counts[t] = (counts[t] || 0) + 1));
    const view = { top: '👁 TOP-DOWN', section: '🔬 MICROSCOPE · CROSS-SECTION', perspective: '⚠ BOSS · PERSPECTIVE' }[L.view];
    const rows = Object.entries(counts).map(([t, c]) => {
      const z = ZIT_TYPES[t];
      const fresh = L.fresh.includes(t);
      return `<div class="zrow ${fresh ? 'fresh' : ''}">${zitIcon(t, true)}
        <div class="zinfo"><div class="zname">${c > 1 ? `${c}× ` : ''}${z.name}${fresh ? ' <em>NEW!</em>' : ''}</div>
        <div class="zblurb">${z.blurb}</div>
        <div class="stats"><span>SIZE ${bar(z.radius / 1.6)}</span><span>PRESS ${bar(z.pMax / 0.85)}</span><span>SQUEEZE ${bar(z.sMax / 0.9)}</span><span>PAIN ${bar(z.sens / 2)}</span></div></div></div>`;
    }).join('');
    const el = this.screen(h(`
      <div class="modal card intro">
        <div class="lvl">LEVEL ${L.n}${L.boss ? ' · BOSS' : ''}</div>
        <div class="world">${L.world.name}</div>
        <div class="view">${view}</div>
        <div class="zlist">${rows}</div>
        <div class="meta"><span>🚪 MOM ETA <b>${fmtT(L.time)}</b></span><span>BEST <b>${'<i class="pstar"></i>'.repeat(d.stars[L.n] || 0) || '—'}</b></span></div>
        <div class="tip">TIP: ${pick(TIPS)}</div>
        <div class="row"><button id="back">MAP</button><button class="go" id="go">SQUEEZE ▶</button></div>
      </div>`));
    this.btn(el, '#back', () => this.app.toMap());
    this.btn(el, '#go', () => this.app.begin());
  }

  // ---------------- HUD ----------------
  buildHud() {
    this.hud.innerHTML = `
      <div class="hud-top">
        <button class="sq ui-hit" id="pause">❚❚</button>
        <div class="hud-lvl"><b id="hLvl">1</b><small id="hWorld"></small></div>
        <div class="hud-score"><small>SCORE</small><b id="hScore">0</b></div>
        <div class="hud-left" id="hLeft"></div>
      </div>
      <div class="mom"><span class="door">🚪</span><div class="momBar"><i id="hMom"></i></div><b id="hTime">0:00</b></div>
      <div class="target" id="tgt"><svg viewBox="0 0 100 100"><g transform="rotate(-90 50 50)">
        <circle class="trk" cx="50" cy="50" r="46" stroke-width="4"/><circle class="pr" cx="50" cy="50" r="46" stroke-width="4"/>
      </g></svg></div>
      <div class="tpanel" id="tpan">
        <div class="tname"></div>
        <div class="meters">
          <div class="meter" id="mS"><label>SQUEEZE</label><div class="track"><i class="fill"></i><i class="mark"></i><i class="gate"></i></div></div>
          <div class="meter" id="mP"><label>PRESSURE</label><div class="track"><i class="band"></i><i class="fill"></i><i class="needle"></i></div></div>
          <div class="meter pain" id="mO"><label>OUCH</label><div class="track"><i class="fill"></i></div></div>
        </div>
        <div class="tstate"></div>
      </div>
      <div class="chip" id="chip"></div>
      <div class="hint" id="hint"></div>
      <div class="micro-label">400× · DERMAL CROSS-SECTION · SPECIMEN #<span id="spec">0</span></div>`;
    this.btn(this.hud, '#pause', () => this.app.pause());
    this.el = {
      lvl: $('#hLvl'), world: $('#hWorld'), score: $('#hScore'), left: $('#hLeft'), mom: $('#hMom'), time: $('#hTime'),
      sFill: $('#mS .fill'), sMark: $('#mS .mark'), pFill: $('#mP .fill'), pBand: $('#mP .band'), pNeedle: $('#mP .needle'),
      oFill: $('#mO .fill'), oMeter: $('#mO'), sGate: $('#mS .gate'), tgt: $('#tgt'), tpr: $('#tgt .pr'), pan: $('#tpan'), tname: $('#tpan .tname'), tstate: $('#tpan .tstate'),
      chip: $('#chip'), hint: $('#hint'), spec: $('#spec'),
    };
  }

  showHud(on, L) {
    this.hud.hidden = !on;
    if (on && L) {
      this.el.lvl.textContent = `LVL ${L.n}`;
      this.el.world.textContent = L.world.name;
      this.hud.dataset.view = L.view;
      this.el.spec.textContent = String(1000 + L.n * 37);
      this.hintUntil = performance.now() + (L.n <= 3 ? 1e9 : 7000);
      this._lastLeft = -1;
    }
    if (on) this.clear();
  }

  hudUpdate(g, screen, input) {
    const e = this.el;
    e.score.textContent = String(g.score).padStart(6, '0');
    e.time.textContent = fmtT(g.time);
    const tf = g.time / g.timeLimit;
    e.mom.style.width = `${tf * 100}%`;
    e.mom.parentElement.parentElement.classList.toggle('urgent', g.time < 10);
    if (g.left !== this._lastLeft) {
      this._lastLeft = g.left;
      e.left.innerHTML = this.app.game.zits.map((z) => `<span class="zi zi-${ICON[z.def.type]} ${z.popped ? 'gone' : ''}"></span>`).join('');
    }
    e.sFill.style.width = `${g.S * 100}%`;
    e.pFill.style.width = `${g.P * 100}%`;
    e.pNeedle.style.left = `${g.P * 100}%`;
    e.oFill.style.width = `${Math.min(1, g.pain) * 100}%`;
    e.oMeter.classList.toggle('hot', g.pain > 0.65);
    if (g.req) {
      e.pBand.style.left = `${Math.max(0, g.req.lo) * 100}%`;
      e.pBand.style.width = `${(Math.min(1, g.req.hi) - Math.max(0, g.req.lo)) * 100}%`;
      e.pBand.style.opacity = 1;
      e.sMark.style.left = `${g.req.sReq * 100}%`;
      e.sMark.style.opacity = 1;
      const inBand = g.P >= g.req.lo && g.P <= g.req.hi;
      const over = g.P > g.req.hi;
      e.pFill.className = `fill ${over ? 'over' : inBand ? 'ok' : ''}`;
      e.sFill.className = `fill ${g.S >= g.req.sReq - 0.02 ? 'ok' : ''}`;
    } else {
      e.pBand.style.opacity = 0; e.sMark.style.opacity = 0;
    }
    if (g.target && screen && g.target.popped === false) {
      const z = g.target;
      // A yellow ring on the zit shows pop progress; the bars float beside it so
      // your eyes never have to leave the zit.
      const R = Math.max(26, Math.min(screen.r * 1.25 + 8, Math.min(innerWidth, innerHeight) * 0.36));
      e.tgt.style.display = 'block';
      e.tgt.style.transform = `translate(${screen.x - R}px, ${screen.y - R}px)`;
      e.tgt.style.width = e.tgt.style.height = `${R * 2}px`;
      const C = 2 * Math.PI * 46;
      e.tpr.style.strokeDasharray = `${Math.max(0, Math.min(1, z.p)) * C} ${C}`;
      e.sGate.style.left = `${(z.def.sMax - 0.03) * 100}%`;
      // Panel goes right of the zit, else left, else below/above (narrow phones).
      const pw = e.pan.offsetWidth, ph = e.pan.offsetHeight, W = innerWidth, H = innerHeight, m = 10;
      const top = 110, bot = H - 70;
      let px, py;
      if (screen.x + R + m + pw <= W - m) { px = screen.x + R + m; py = screen.y - ph / 2; }
      else if (screen.x - R - m - pw >= m) { px = screen.x - R - m - pw; py = screen.y - ph / 2; }
      else {
        px = screen.x - pw / 2;
        py = screen.y + R + m + ph <= bot ? screen.y + R + m : screen.y - R - m - ph;
      }
      px = Math.max(m, Math.min(W - m - pw, px));
      py = Math.max(top, Math.min(bot - ph, py));
      // ease toward the spot so camera shake doesn't make the panel jitter
      if (!this.panPos || e.pan.style.display !== 'block') this.panPos = { x: px, y: py };
      this.panPos.x += (px - this.panPos.x) * 0.25; this.panPos.y += (py - this.panPos.y) * 0.25;
      e.pan.style.display = 'block';
      e.pan.style.transform = `translate(${Math.round(this.panPos.x)}px, ${Math.round(this.panPos.y)}px)`;
      e.pan.classList.toggle('hot', g.pain > 0.65);
      e.tname.textContent = z.def.name + (z.chambers > 1 ? ` · ${z.chamber + 1}/${z.chambers}` : '');
      let st = '';
      if (z.grace > 0) st = `BREATHE… ${Math.ceil(z.grace)}`;
      else if (z.retreat > 0.2) st = 'IT\'S HIDING! EASE OFF';
      else if (z.lastOver > 0.05) st = 'TOO HARD!';
      else if (z.needClose) st = 'FINGERS CLOSER TO POP!';
      else if (z.inBand) st = 'PERFECT';
      else if (g.req && g.S < g.req.sReq - 0.1 && g.P > 0.05) st = 'SQUEEZE CLOSER';
      else if (g.req && g.P < g.req.lo && g.S > 0.1) st = 'PUSH HARDER';
      e.tstate.textContent = st;
      e.tstate.className = `tstate ${st === 'PERFECT' ? 'ok' : st ? 'warn' : ''}`;
    } else { e.tgt.style.display = 'none'; e.pan.style.display = 'none'; }
    e.chip.textContent = input.label();
    const wrongOrder = !!(input.pinchNoClick && input.pinchActive && input.S > 0.15);
    // macOS drops the deep press once the clicked finger has moved
    const moved = !!(input.sensor === 'force' && input.down && input.movedWhileDown && !input.forceClicked && g.req && g.P < g.req.lo);
    const nag = wrongOrder || moved;
    if (nag) this.hintUntil = Math.max(this.hintUntil, performance.now() + 4000);
    if (wrongOrder) this.nagText = '✋ <b>CLICK FIRST, THEN PINCH.</b> macOS won\'t read pressure once a pinch has started. Lift, click and hold, then pinch.';
    else if (moved) this.nagText = '☝ <b>KEEP THE CLICKING FINGER STILL.</b> macOS cancels the deep press once it slides. Lift, click again, pinch with the other finger.';
    if (nag) this.nagUntil = performance.now() + 2500;
    const nagging = performance.now() < (this.nagUntil || 0);
    const showHint = performance.now() < this.hintUntil;
    e.hint.style.opacity = showHint ? 1 : 0;
    e.hint.classList.toggle('nag', nagging);
    if (showHint) e.hint.innerHTML = nagging ? this.nagText : this.hintText(input);
  }

  hintText(input) {
    const src = input.squeezeSource, sen = input.sensor;
    if (sen === 'force' || (this.app.isMac && this.app.isSafari)) return '<b>Click and hold</b> the zit (keep that finger still), <b>then pinch</b> to squeeze · press deeper to <b>push</b>';
    if (sen !== 'ramp') return `${src === 'fingers' ? 'Pinch two fingers' : 'Drag'} to <b>squeeze</b> · press harder to <b>push</b>`;
    if (src === 'fingers' || (this.app.touch && src !== 'pinch')) return 'Pinch two fingers to <b>squeeze</b> · keep holding to <b>push</b>. Or one finger: drag sideways = squeeze, drag up = push';
    if (src === 'pinch') return 'Pinch to <b>squeeze</b> · hold SPACE to <b>push</b> (or click + drag: sideways = squeeze, up = push)';
    return 'Grab the zit: drag <b>sideways to squeeze</b>, drag <b>up to push</b>. Trackpad pinch works too.';
  }

  // ---------------- juice ----------------
  shout(text) {
    const el = h(`<div class="shout">${text}</div>`);
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  ouch(over) {
    const words = ['OW!', 'OUCH!', 'AAGH!', 'EEK!', 'MY FACE!', 'WHY?!'];
    const el = h(`<div class="ouch" style="left:${20 + Math.random() * 60}%;top:${25 + Math.random() * 40}%">${pick(words)}</div>`);
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }
  popText(s, pts, clean, combo, z) {
    if (!s) s = { x: innerWidth / 2, y: innerHeight / 2 };
    const word = z.def.plug ? 'SHLOOP!' : clean > 0.9 ? pick(['SQUEEPOW!', 'PERFECT POP!', 'CLEAN!']) : clean > 0.5 ? pick(['POP!', 'SPLORT!', 'BLAMMO!']) : pick(['MESSY!', 'SPLATTER!', 'OOF. POP.']);
    const el = h(`<div class="poptext" style="left:${s.x}px;top:${s.y}px"><b>${word}</b><span>+${pts}</span>${combo > 1 ? `<em>COMBO ×${combo}</em>` : ''}</div>`);
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }

  resizeMirror() {
    const s = 3;
    this.mirror.width = Math.ceil(innerWidth / s); this.mirror.height = Math.ceil(innerHeight / s);
    this.drips = [];
  }
  clearMirror() { this.mctx.clearRect(0, 0, this.mirror.width, this.mirror.height); this.drips = []; }
  splat(u, v, size, color) {
    const c = this.mctx, W = this.mirror.width, H = this.mirror.height;
    const x = (u + (Math.random() - 0.5) * 0.5) * W, y = (v + (Math.random() - 0.5) * 0.5) * H, r = Math.max(3, size * (W / 45));
    const col = `rgb(${Math.round(Math.pow(color.r, 1 / 2.2) * 255)},${Math.round(Math.pow(color.g, 1 / 2.2) * 255)},${Math.round(Math.pow(color.b, 1 / 2.2) * 255)})`;
    c.fillStyle = col;
    c.globalAlpha = 0.9;
    for (let i = 0; i < 6; i++) {
      c.beginPath(); c.arc(x + (Math.random() - 0.5) * r * 2, y + (Math.random() - 0.5) * r * 2, r * (0.3 + Math.random() * 0.7), 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fillRect(Math.round(x - r * 0.3), Math.round(y - r * 0.4), Math.max(1, r * 0.3), Math.max(1, r * 0.3));
    if (Math.random() < 0.4) this.drips.push({ x: x + (Math.random() - 0.5) * r, y, w: Math.max(1, r * 0.35), col, left: 8 + Math.random() * 28 });
  }
  frame(dt) {
    const c = this.mctx;
    for (const d of this.drips) {
      if (d.left <= 0) continue;
      const dy = dt * (6 + Math.random() * 10);
      c.globalAlpha = 0.85; c.fillStyle = d.col;
      c.fillRect(Math.round(d.x - d.w / 2), Math.round(d.y), Math.ceil(d.w), Math.ceil(dy) + 1);
      d.y += dy; d.left -= dy;
    }
    this.drips = this.drips.filter((d) => d.left > 0);
    // slow fade
    this._fade = (this._fade || 0) + dt;
    if (this._fade > 0.12) {
      this._fade = 0;
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = 0.035; c.fillStyle = '#000';
      c.fillRect(0, 0, this.mirror.width, this.mirror.height);
      c.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------- results ----------------
  result(res) {
    this.showHud(false);
    const L = res.level;
    let el;
    if (res.won) {
      const lines = [
        ['Zits popped', res.score],
        ['Mom-free time bonus', res.timeBonus],
        ['Composure bonus', res.painBonus],
      ];
      el = this.screen(h(`
        <div class="modal card result win">
          <div class="lvl">LEVEL ${L.n} CLEARED</div>
          <div class="bigword">SQUEEPOW!</div>
          <div class="stars">${[0, 1, 2].map((i) => `<i class="pstar" data-i="${i}"></i>`).join('')}</div>
          <div class="lines">${lines.map(([k, v]) => `<div><span>${k}</span><b>+${v}</b></div>`).join('')}
            <div class="total"><span>TOTAL</span><b>${res.total}${res.newBest ? ' <em>NEW BEST</em>' : ''}</b></div></div>
          <div class="ml">Extracted: <b>${res.ml.toFixed(2)} mL</b> · Peak pain: <b>${Math.round(res.maxPain * 100)}%</b></div>
          <div class="review">${pick(REVIEWS[res.stars])}</div>
          <div class="row"><button id="map">MAP</button><button id="retry">↻</button>${L.n < LEVEL_COUNT ? '<button class="go" id="next">NEXT ▶</button>' : ''}</div>
        </div>`));
      el.querySelectorAll('.stars i').forEach((s, i) => {
        if (i < res.stars) setTimeout(() => { s.classList.add('on'); this.app.audio.star(i); }, 500 + i * 380);
      });
      this.btn(el, '#next', () => this.app.play(L.n + 1));
    } else {
      const R = {
        faint: ['YOU FAINTED', 'Pain threshold exceeded. You are now lying on the cold bathroom tiles, thinking about your choices.'],
        mom: ['MOM WALKED IN', '"WHAT are you DOING to your FACE?" This will come up at dinner. For years.'],
      }[res.reason];
      el = this.screen(h(`
        <div class="modal card result lose">
          <div class="lvl">LEVEL ${L.n} FAILED</div>
          <div class="bigword bad">${R[0]}</div>
          <div class="why">${R[1]}</div>
          <div class="ml">Popped ${res.popped} of ${res.total}</div>
          <div class="review">"${res.reason === 'faint' ? 'Ease off when the needle goes red. Medicine!' : 'Faster. Your mother is a patient woman, but not that patient.'}" — Dr. Dermot Pore</div>
          <div class="row"><button id="map">MAP</button><button class="go" id="retry">TRY AGAIN ↻</button></div>
        </div>`));
    }
    this.btn(el, '#map', () => this.app.toMap());
    this.btn(el, '#retry', () => this.app.play(L.n));
  }

  pauseMenu() {
    const el = this.screen(h(`
      <div class="modal card pause">
        <div class="bigword">PAUSED</div>
        <div class="why">The zit waits. The zit is patient.</div>
        <div class="col"><button class="go" id="res">RESUME</button><button id="retry">RESTART</button><button id="set">SETTINGS</button><button id="map">QUIT TO MAP</button></div>
      </div>`));
    this.btn(el, '#res', () => this.app.resume());
    this.btn(el, '#retry', () => this.app.play(this.app.game.level.n));
    this.btn(el, '#map', () => this.app.toMap());
    this.btn(el, '#set', () => this.settings(() => this.pauseMenu()));
  }

  // ---------------- settings ----------------
  settings(back) {
    const d = this.app.save.data;
    const prev = this.layer.firstElementChild;
    const el = h(`
      <div class="modal card settings">
        <div class="bigword">SETTINGS</div>
        <div class="opts">
          <label>Sound <button data-k="sound">${d.sound ? 'ON' : 'OFF'}</button></label>
          <label>Muzak <button data-k="music">${d.music ? 'ON' : 'OFF'}</button></label>
          <label>Gore level <button data-k="gore">${['CLINICAL', 'GROSS', 'UNHINGED'][d.gore]}</button></label>
          <label>Pus color <button data-k="rainbow">${d.rainbow ? 'RAINBOW 🌈' : 'CLASSIC'}</button></label>
          <label>Push curve <button data-k="curve">${['GENTLE', 'NORMAL', 'SNAPPY'][d.curve ?? 0]}</button></label>
          <label>Pixels <button data-k="chunky">${d.chunky ? 'CHUNKY' : 'CRISP'}</button></label>
          <label>Progress <button data-k="reset" class="danger">RESET</button></label>
        </div>
        <div class="row"><button class="go" id="done">DONE</button></div>
      </div>`);
    el.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
      this.app.audio.unlock(); this.app.audio.click();
      const k = b.dataset.k;
      if (k === 'curve') { d.curve = ((d.curve ?? 0) + 1) % 3; b.textContent = ['GENTLE', 'NORMAL', 'SNAPPY'][d.curve]; }
      else if (k === 'gore') { d.gore = (d.gore + 1) % 3; b.textContent = ['CLINICAL', 'GROSS', 'UNHINGED'][d.gore]; }
      else if (k === 'reset') {
        if (b.dataset.arm) { this.app.save.reset(); b.textContent = 'DONE'; return; }
        b.dataset.arm = 1; b.textContent = 'SURE?'; return;
      } else {
        d[k] = !d[k];
        b.textContent = k === 'rainbow' ? (d[k] ? 'RAINBOW 🌈' : 'CLASSIC') : k === 'chunky' ? (d[k] ? 'CHUNKY' : 'CRISP') : d[k] ? 'ON' : 'OFF';
      }
      this.app.save.write();
      this.app.applySettings();
    }));
    this.screen(el);
    this.btn(el, '#done', () => (back ? back() : prev ? this.screen(prev) : this.title()));
  }

  // ---------------- squeeze lab ----------------
  lab() {
    const el = this.screen(h(`
      <div class="lab">
        <div class="lab-panel ui-hit">
          <div class="bigword small">SQUEEZE LAB™</div>
          <div class="why" id="labHow"></div>
          <div class="srcs" id="labSrc"></div>
          <div class="meters lab-meters">
            <div class="meter" id="lS"><label>SQUEEZE</label><div class="track"><i class="fill"></i></div></div>
            <div class="meter" id="lP"><label>PRESSURE</label><div class="track"><i class="fill"></i></div></div>
          </div>
          <div class="raw" id="labRaw"></div>
          <canvas class="trace" id="labTrace" width="480" height="110"></canvas>
          <div class="raw" id="labEv"></div>
          <div class="row"><button id="cal">CALIBRATE MAX FORCE</button><button class="go" id="done">DONE</button></div>
        </div>
      </div>`));
    this.btn(el, '#done', () => this.app.closeLab());
    this.btn(el, '#cal', () => this.app.calibrate((msg) => ($('#cal', el).textContent = msg)));
    this.labEl = el;
  }

  labUpdate(input) {
    const el = this.labEl;
    if (!el || !el.isConnected) return;
    $('#lS .fill', el).style.width = `${input.S * 100}%`;
    $('#lP .fill', el).style.width = `${input.P * 100}%`;
    const ok = (b) => (b ? '<b class="y">✓</b>' : '<b class="n">·</b>');
    $('#labSrc', el).innerHTML = `
      <div>${ok(input.forceSeen)} Force Touch pressure (Safari)</div>
      <div>${ok(input.gestureSeen || input.wheelPinchSeen)} Trackpad pinch</div>
      <div>${ok(input.touchPinchSeen)} Two-finger touch</div>
      <div>${ok(input.pressureSeen || input.touchForceSeen)} Other pressure sensor</div>
      <div>${ok(true)} Hold-to-push fallback</div>`;
    $('#labRaw', el).textContent = `mode: ${input.label()}${input.forceSeen ? ` · force ${input.rawForce.toFixed(2)} (click ≈ 1.00, max ${input.forceMax.toFixed(2)}, curve ${['gentle', 'normal', 'snappy'][this.app.save.data.curve ?? 0]})` : ''}`;
    const how = this.app.isMac && this.app.isSafari
      ? 'Grip order matters: <b>click and hold first, then pinch</b>, and <b>keep the clicking finger still</b>. macOS only reads pressure during a click, and it cancels the deep press if the clicked finger slides. The on-screen fingers close exactly as much as yours do; press deeper to <b>push</b>. A plain click is zero pressure; pressing deeper adds more. Calibrate so your firmest comfortable press reads 100%.'
      : this.app.isMac
        ? 'This browser hides trackpad pressure. Pinch to <b>squeeze</b> and hold <b>SPACE</b> to push, or click the zit and drag <b>sideways = squeeze, up = push</b>. For real Force Touch, open this page in <b>Safari</b>.'
        : this.app.touch
          ? 'Pinch two fingers on the zit to <b>squeeze</b>; your screen can\'t feel force, so pressure <b>builds while you hold</b>. Or use one finger: drag <b>sideways = squeeze, up = push</b>.'
          : 'Click the zit and drag <b>sideways to squeeze, up to push</b>. Trackpad pinch squeezes too, with <b>SPACE</b> to push.';
    $('#labHow', el).innerHTML = how;
    this.drawTrace($('#labTrace', el), input);
  }

  // Live 4 s trace: yellow = raw force (0..3, dashed lines at click 1.0 and
  // force-click 2.0), pink = game pressure P, grey band = button held.
  drawTrace(cv, input) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, tr = input.trace;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, W, H);
    if (!tr.length) return;
    const t1 = tr[tr.length - 1].t, X = (t) => W - ((t1 - t) / 4000) * W;
    g.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = 1; i < tr.length; i++) if (tr[i].d) g.fillRect(X(tr[i - 1].t), 0, X(tr[i].t) - X(tr[i - 1].t) + 1, H);
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([4, 4]);
    for (const f of [1, 2]) { const y = H - (f / 3) * H; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.setLineDash([]);
    const line = (col, v) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); tr.forEach((s, i) => (i ? g.lineTo(X(s.t), H - v(s) * (H - 4) - 2) : g.moveTo(X(s.t), H - v(s) * (H - 4) - 2))); g.stroke(); };
    line('#ffd23f', (s) => Math.min(1, s.f / 3));
    line('#ff5fa2', (s) => s.p);
    // ticks where force events arrived; a gap while held = macOS stopped sending
    g.fillStyle = '#7dffb0';
    for (let i = 1; i < tr.length; i++) if (tr[i].n !== tr[i - 1].n) g.fillRect(X(tr[i].t), H - 5, 2, 5);
    const held = input.down ? Math.round(performance.now() - input.downT) : 0;
    const since = input.lastForceT ? Math.round(performance.now() - input.lastForceT) : -1;
    $('#labEv', this.labEl).textContent = input.forceSeen
      ? `held ${held}ms · last force event ${since}ms ago · ${input.forceLogs.join(' → ') || 'no force stages yet'}`
      : 'Click and hold here, wait 2 s, then press deeper. Green ticks = pressure events arriving.';
  }
}
