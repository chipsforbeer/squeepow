// Input: two analog channels, SQUEEZE (S, 0..1) and PRESSURE (P, 0..1).
//
// Sources, best first:
//   Pressure: Safari Force Touch (webkitForce 0..3) → pointer pressure (pens,
//             some Chrome builds) → touch.force (3D-touch / some Android)
//             → fallback "hold to push harder" ramp (click, touch or Space).
//   Squeeze:  Safari pinch (gesture* scale) → Chrome/Firefox trackpad pinch
//             (ctrl+wheel) → real two-finger distance on touch screens
//             → click/touch-drag distance (the "thumb + index" grip).
// Every source feeds the same two numbers, so the game never cares which.

const isUI = (e) => !!(e.target && e.target.closest && e.target.closest('button, .modal, .ui-hit'));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Input {
  constructor(el, save) {
    this.el = el;
    this.save = save;
    this.S = 0; this.P = 0;
    this.x = innerWidth / 2; this.y = innerHeight / 2;
    this.down = false; this.space = false;
    this.touches = 0;
    this.sPinch = 0; this.sDrag = 0; this.sTouch = 0;
    this.pinchActive = false; this.lastWheel = -1e9;
    this.rawForce = 0; this.forceSeen = false;
    this.rawPressure = 0; this.pressureSeen = false;
    this.touchForce = 0; this.touchForceSeen = false; this.tfMin = 9; this.tfMax = 0;
    this.ramp = 0; this.pDrag = 0; this.wheelBase = 1; this.wheelScale = 1;
    this.dragScale = 160;
    this.dragStart = null;
    this.gestureSeen = false; this.wheelPinchSeen = false; this.touchPinchSeen = false;
    this.peakForce = 0;
    this.lastForceT = 0; this.forceEvents = 0; this.downT = 0;
    this.trace = []; this.forceLogs = [];
    this.active = false; // only hijack gestures while a level / lab is running
    this.onPress = null;
    this._bind();
  }

  // Force Touch reports ~1.0 at the click and up to ~3 at full press.
  // A plain click is our zero; forceMax is the calibrated 'as hard as I like'.
  get forceMax() { return this.save.data.forceMax3 || 2.9; }

  _bind() {
    const el = this.el;
    const opts = { passive: false };
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') { this.x = e.clientX; this.y = e.clientY; }
      this._pressure(e);
      if (this.down && this.dragStart && e.pointerType !== 'touch') {
        if (Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y) > 8) this.movedWhileDown = true;
        this._drag(e.clientX, e.clientY);
      }
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (isUI(e)) return;
      if (e.button !== 0) return;
      this.down = true; this.downT = performance.now(); this.movedWhileDown = false; this.forceClicked = false;
      this.x = e.clientX; this.y = e.clientY;
      this.dragStart = { x: e.clientX, y: e.clientY };
      try { e.target.setPointerCapture(e.pointerId); } catch {}
      this._pressure(e);
      this.onPress && this.onPress();
    });
    const up = (e) => {
      if (e.pointerType === 'touch') return;
      this.down = false; this.dragStart = null; this.rawPressure = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    // Safari Force Touch
    // macOS cancels the deep press (force click) if the clicked finger moves
    // after the click. We can't change that; the HUD coaches 'keep it still'.
    el.addEventListener('webkitmouseforcewillbegin', (e) => { this.forceLog('willbegin'); if (this.active) e.preventDefault(); }, opts);
    el.addEventListener('webkitmouseforcedown', (e) => { this.forceLog('forcedown'); this.forceClicked = true; if (this.active) e.preventDefault(); }, opts);
    el.addEventListener('webkitmouseforceup', () => this.forceLog('forceup'));
    el.addEventListener('webkitmouseforcechanged', (e) => {
      this.rawForce = e.webkitForce || 0;
      this.forceSeen = true;
      this.lastForceT = performance.now();
      this.forceEvents++;
      this.peakForce = Math.max(this.peakForce, this.rawForce);
    });

    // Safari pinch
    let base = 0;
    // Pinch maps 1:1 onto the on-screen finger gap: the gap shrinks by the same
    // ratio your real fingers do. Fingers nearly touching (scale ~0.15) = fully squeezed.
    // macOS only reports Force Touch pressure during a click. Once a two-finger
    // gesture starts without a click, the trackpad won't click until you lift.
    // Nothing in a web page can change that, so we spot the wrong order and coach it.
    el.addEventListener('gesturestart', (e) => {
      e.preventDefault(); this.gestureSeen = true; this.pinchActive = true; base = 1 - this.sPinch;
      this.pinchNoClick = !this.down;
    }, opts);
    el.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      this.sPinch = this._gap(base, e.scale);
      if (e.clientX) { this.x = e.clientX; this.y = e.clientY; }
    }, opts);
    el.addEventListener('gestureend', (e) => { e.preventDefault(); this.pinchActive = false; this.pinchNoClick = false; }, opts);

    // Chrome / Firefox trackpad pinch arrives as ctrl+wheel
    window.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      if (this.active) e.preventDefault();
      if (!this.active || this.gestureSeen) return;
      this.wheelPinchSeen = true;
      const now = performance.now();
      if (now - this.lastWheel > 400) { this.wheelBase = 1 - this.sPinch; this.wheelScale = 1; }
      this.lastWheel = now;
      this.wheelScale *= Math.exp(-e.deltaY / 100); // Chrome: zoom factor = exp(-deltaY/100)
      this.sPinch = this._gap(this.wheelBase, this.wheelScale);
    }, opts);

    // Touch screens: real fingers
    let d0 = 0, s0 = 0;
    const tinfo = (e) => {
      const t = e.touches;
      this.touches = t.length;
      if (!t.length) return;
      let fx = 0, fy = 0, f = 0;
      for (const p of t) { fx += p.clientX; fy += p.clientY; f += p.force || 0; }
      this.x = fx / t.length; this.y = fy / t.length;
      f /= t.length;
      if (f > 0) {
        this.tfMin = Math.min(this.tfMin, f); this.tfMax = Math.max(this.tfMax, f);
        if (this.tfMax - this.tfMin > 0.08) this.touchForceSeen = true;
      }
      this.touchForce = f;
    };
    el.addEventListener('touchstart', (e) => {
      if (isUI(e)) return;
      if (this.active) e.preventDefault();
      tinfo(e);
      const t = e.touches;
      if (t.length >= 2) {
        d0 = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        s0 = Math.max(this.sTouch, this.sDrag);
        this.touchPinchSeen = true; this.sDrag = 0;
      } else if (t.length === 1) {
        this.dragStart = { x: t[0].clientX, y: t[0].clientY };
        this.onPress && this.onPress();
      }
    }, opts);
    el.addEventListener('touchmove', (e) => {
      if (isUI(e) && !this.touches) return;
      if (this.active) e.preventDefault();
      tinfo(e);
      const t = e.touches;
      if (t.length >= 2 && d0 > 0) {
        const d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        this.sTouch = clamp01(s0 + (d0 - d) / Math.max(90, d0 * 0.75));
      } else if (t.length === 1 && this.dragStart) this._drag(t[0].clientX, t[0].clientY);
    }, opts);
    const tend = (e) => {
      tinfo(e);
      if (e.touches.length < 2) d0 = 0;
      if (e.touches.length === 0) { this.dragStart = null; }
      else if (e.touches.length === 1) this.dragStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    el.addEventListener('touchend', tend);
    el.addEventListener('touchcancel', tend);

    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && this.active) { this.space = true; e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') this.space = false; });
    window.addEventListener('blur', () => { this.down = false; this.space = false; this.touches = 0; });
    // Stop Safari page-zoom on the whole document while playing
    document.addEventListener('gesturestart', (e) => { if (this.active) e.preventDefault(); }, opts);
  }

  // Drag grip. With a real pressure sensor any drag distance squeezes.
  // Without one, sideways = squeeze and upward = push, so a plain mouse
  // still gets two independent analog axes.
  _drag(x, y) {
    const dx = x - this.dragStart.x, dy = y - this.dragStart.y;
    if (this.sensor === 'ramp') {
      this.sDrag = clamp01(Math.abs(dx) / this.dragScale);
      this.pDrag = clamp01(-dy / (this.dragScale * 1.1));
    } else {
      this.sDrag = clamp01(Math.hypot(dx, dy) / this.dragScale);
      this.pDrag = 0;
    }
  }

  _gap(startGap, scale) {
    return clamp01(1 - startGap * clamp01((scale - 0.15) / 0.85));
  }

  _pressure(e) {
    const p = e.pressure;
    if (e.pointerType === 'pen' || (e.pointerType === 'mouse' && p > 0 && p !== 0.5 && p !== 1)) {
      this.pressureSeen = true;
    }
    this.rawPressure = this.down ? p : 0;
  }

  // Squeeze Lab diagnostics: which force events arrived, and when (ms after the click).
  forceLog(name) {
    const t = this.down ? Math.round(performance.now() - this.downT) : -1;
    this.forceLogs.push(`${name}${t >= 0 ? ` @${t}ms` : ''}`);
    if (this.forceLogs.length > 4) this.forceLogs.shift();
  }

  get pressing() { return this.down || this.touches > 0 || this.space; }

  get sensor() {
    if (this.forceSeen) return 'force';
    if (this.pressureSeen) return 'pointer';
    if (this.touchForceSeen) return 'touch';
    return 'ramp';
  }

  get squeezeSource() {
    if (this.gestureSeen) return 'pinch';
    if (this.touchPinchSeen) return 'fingers';
    if (this.wheelPinchSeen) return 'pinch';
    return 'drag';
  }

  label() {
    const p = { force: 'FORCE TOUCH', pointer: 'PRESSURE PEN', touch: '3D TOUCH', ramp: this.touches >= 2 || this.touchPinchSeen || (this.touchDevice && !this.dragStart) ? 'HOLD = PUSH' : 'DRAG UP = PUSH' }[this.sensor];
    const s = { pinch: 'PINCH', fingers: 'TWO FINGERS', drag: this.touchDevice && !this.dragStart ? 'PINCH' : this.sensor === 'ramp' ? 'DRAG SIDEWAYS' : 'DRAG' }[this.squeezeSource];
    return `${s} + ${p}`;
  }

  reset() {
    this.sPinch = 0; this.sDrag = 0; this.sTouch = 0; this.ramp = 0; this.pDrag = 0; this.S = 0; this.P = 0;
    if (this.dragStart) this.dragStart = { x: this.x, y: this.y };
  }

  update(dt) {
    const now = performance.now();
    const wheelLive = now - this.lastWheel < 650;
    if (!this.pinchActive && !wheelLive) this.sPinch = Math.max(0, this.sPinch - dt * 1.4);
    if (!this.down && this.touches === 0) this.sDrag = Math.max(0, this.sDrag - dt * 3);
    if (this.touches < 2) this.sTouch = Math.max(0, this.sTouch - dt * 3);
    const S = Math.max(this.sPinch, this.sDrag, this.sTouch);

    let P;
    const s = this.sensor;
    // Push curve: a higher exponent spreads the low pressures over more finger travel.
    const curve = [2.4, 1.9, 1.4][this.save.data.curve ?? 0];
    if (s === 'force') P = Math.pow(clamp01((this.rawForce - 1.03) / (this.forceMax - 1.03)), curve);
    else if (s === 'pointer') P = clamp01(this.rawPressure);
    else if (s === 'touch') P = Math.pow(clamp01((this.touchForce - this.tfMin) / Math.max(0.2, this.tfMax - this.tfMin)), 1.4);
    else P = 0;

    // Fallbacks: drag-up (mouse / one finger), hold-to-ramp (two-finger pinch
    // on a screen with no force sensor), and SPACE anywhere.
    if (!this.down && this.touches === 0) this.pDrag = Math.max(0, this.pDrag - dt * 3);
    const rampOn = (s === 'ramp' && this.touches >= 2) || this.space;
    this.ramp = clamp01(this.ramp + (rampOn ? 0.3 : -0.9) * dt);
    P = Math.max(P, this.ramp, s === 'ramp' ? this.pDrag : 0);

    this.S += (S - this.S) * Math.min(1, dt * 18);
    // Heavier damping for real force sensors so the needle doesn't jitter or swing.
    this.P += (P - this.P) * Math.min(1, dt * (s === 'force' || s === 'touch' ? 6 : 14));

    // ~4 s of history for the lab's live trace
    this.trace.push({ t: now, f: this.rawForce, p: this.P, d: this.down, n: this.forceEvents });
    while (this.trace.length && now - this.trace[0].t > 4000) this.trace.shift();
  }
}
