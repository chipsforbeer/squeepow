import * as THREE from 'three';

// The 3D world: a deformable patch of skin (top-down and boss perspective
// views), a sliced skin block under a microscope (cross-section view), two
// blocky fingers, zit heads with optional faces, and a pus particle system.

const N = 150, SIZE = 16;          // skin grid
const SX = 200, SY = 66, SECW = 15, SECD = 4.4, STRIP = 12, STRIPD = 3.4; // section grid

const C = (hex) => new THREE.Color(hex);
const PAL = {
  pus: C(0xfff0a8), pusDeep: C(0xf2c94c), inflamed: C(0xe23a58), bruise: C(0x8a2a5a),
  black: C(0x2a1c16), corneum: C(0xf4cdb0), dermis: C(0xeba0a0), dermisDeep: C(0xd98a94),
  collagen: C(0xf6c4c0), fat: C(0xf4d77a), fatEdge: C(0xd4a94e), artery: C(0xc8243c), vein: C(0x4a5bc4),
  follicle: C(0xb86b5a), gland: C(0xf7e3a0), hair: C(0x3b2418), melanin: C(0x8a5a3c), blood: C(0xb3122e),
};

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tmpC = new THREE.Color();

function lambert(color, extra = {}) { return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }); }

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    this.scene.add(new THREE.HemisphereLight(0xfff0e6, 0x6a2a44, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(-4, 8, 5);
    this.scene.add(sun);
    this.mode = 'top';
    this.aspect = 1;
    this.zits = [];
    this.views = [];
    this.skinColor = C(0xe8b08f);
    this.camPos = new THREE.Vector3(0, 6, 2);
    this.camLook = new THREE.Vector3();
    this.camTargetPos = new THREE.Vector3(0, 6, 2);
    this.camTargetLook = new THREE.Vector3();
    this.shake = 0;
    this.rainbow = false;
    this.gore = 1;
    this.onSplat = null;
    this.tips = [new THREE.Vector3(), new THREE.Vector3()];
    this.engage = 0;
    this.buildSkin();
    this.buildSection();
    this.buildFingers();
    this.buildParticles();
    this.buildMarkers();
    this.buildHairs();
    this.springs = [];
  }

  // ---------- construction ----------
  buildSkin() {
    const V = (N + 1) * (N + 1);
    const pos = new Float32Array(V * 3), col = new Float32Array(V * 3);
    this.sNoise = new Float32Array(V); this.sPore = new Float32Array(V);
    this.sH = new Float32Array(V); this.sR = new Float32Array(V); this.sPus = new Float32Array(V);
    this.sX = new Float32Array(V); this.sZ = new Float32Array(V);
    for (let iy = 0; iy <= N; iy++) for (let ix = 0; ix <= N; ix++) {
      const i = iy * (N + 1) + ix;
      const x = -SIZE / 2 + (ix * SIZE) / N, z = -SIZE / 2 + (iy * SIZE) / N;
      this.sX[i] = x; this.sZ[i] = z;
      pos[i * 3] = x; pos[i * 3 + 2] = z;
      this.sNoise[i] = vnoise(x * 1.6, z * 1.6) * 0.6 + vnoise(x * 5.3, z * 5.3) * 0.4;
      this.sPore[i] = hash(ix * 3.1, iy * 7.7) > 0.972 ? 1 : 0;
    }
    const idx = [];
    for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
      const a = iy * (N + 1) + ix, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.skin = new THREE.Mesh(g, lambert(0xffffff, { vertexColors: true }));
    this.scene.add(this.skin);
  }

  buildSection() {
    this.section = new THREE.Group();
    // cut face (XY plane at z=0)
    const V = (SX + 1) * (SY + 1);
    const pos = new Float32Array(V * 3), col = new Float32Array(V * 3);
    this.cX = new Float32Array(V); this.cU = new Float32Array(V);
    for (let iy = 0; iy <= SY; iy++) for (let ix = 0; ix <= SX; ix++) {
      const i = iy * (SX + 1) + ix;
      this.cX[i] = -SECW / 2 + (ix * SECW) / SX;
      this.cU[i] = (iy * SECD) / SY;
      pos[i * 3] = this.cX[i]; pos[i * 3 + 1] = -this.cU[i];
    }
    const idx = [];
    for (let iy = 0; iy < SY; iy++) for (let ix = 0; ix < SX; ix++) {
      const a = iy * (SX + 1) + ix, b = a + 1, c = a + SX + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    let g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.cut = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.section.add(this.cut);
    // top strip running back from the cut
    const TV = (SX + 1) * (STRIP + 1);
    const tpos = new Float32Array(TV * 3), tcol = new Float32Array(TV * 3);
    const tidx = [];
    for (let iz = 0; iz <= STRIP; iz++) for (let ix = 0; ix <= SX; ix++) {
      const i = iz * (SX + 1) + ix;
      tpos[i * 3] = -SECW / 2 + (ix * SECW) / SX; tpos[i * 3 + 2] = -(iz * STRIPD) / STRIP;
    }
    for (let iz = 0; iz < STRIP; iz++) for (let ix = 0; ix < SX; ix++) {
      const a = iz * (SX + 1) + ix, b = a + 1, c = a + SX + 1, d = c + 1;
      tidx.push(a, b, c, b, d, c);
    }
    g = new THREE.BufferGeometry();
    g.setIndex(tidx);
    g.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    this.strip = new THREE.Mesh(g, lambert(0xffffff, { vertexColors: true }));
    this.section.add(this.strip);
    // glass slide underneath
    const slide = new THREE.Mesh(new THREE.BoxGeometry(SECW + 1, 0.15, STRIPD + 1), lambert(0x9fd8e8));
    slide.position.set(0, -SECD - 0.1, -STRIPD / 2);
    this.section.add(slide);
    this.section.visible = false;
    this.scene.add(this.section);
  }

  buildFingers() {
    const skin = lambert(0xe9a988), nail = lambert(0xf7d6d0), tipEdge = lambert(0xfff4ef), crease = lambert(0xc98466);
    this.fingers = [0, 1].map(() => {
      const root = new THREE.Group();     // positioned at tip contact point
      const arm = new THREE.Group();      // tilted body
      root.add(arm);
      const distal = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 0.62), skin);
      distal.position.set(0.5, 0.25, 0);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 0.54), skin);
      pad.position.set(0.02, 0.22, 0);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 0.66), crease);
      knuckle.position.set(1.05, 0.27, 0);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.56, 0.68), skin);
      mid.position.set(1.75, 0.3, 0);
      const n = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.46), nail);
      n.position.set(0.38, 0.52, 0);
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.46), tipEdge);
      e.position.set(0.08, 0.52, 0);
      arm.add(distal, pad, knuckle, mid, n, e);
      arm.rotation.z = 0.42;
      this.scene.add(root);
      return { root, arm };
    });
  }

  buildMarkers() {
    this.markMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    this.markers = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.42), this.markMat);
      this.scene.add(m);
      return m;
    });
  }

  // Two ticks on the skin showing where the fingertips must reach to pop.
  updateMarkers(st, f, sec) {
    const z = st.target;
    const show = z && this.gapFinal && this.engage > 0.3;
    this.markers.forEach((m, i) => {
      m.visible = !!show;
      if (!show) return;
      const s = i === 0 ? -1 : 1;
      const dx = Math.cos(f.ang), dz = -Math.sin(f.ang);
      const cz = sec ? -0.75 : z.z;
      const x = z.x + dx * this.gapFinal * s, zz = cz + dz * this.gapFinal * s;
      const y = sec ? this.secSurface(x) : this.surfaceAt(x, zz, st.S);
      m.position.set(x, y + 0.03, zz);
      m.rotation.y = f.ang;
    });
    this.markMat.color.set(st.S >= (z ? z.def.sMax - 0.03 : 1) ? 0x4dffb8 : 0xffe066);
  }

  buildParticles() {
    const MAX = 1400;
    this.pMax = MAX;
    this.pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lambert(0xffffff), MAX);
    this.pm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pm.setColorAt(0, new THREE.Color());
    this.pm.frustumCulled = false;
    this.scene.add(this.pm);
    this.parts = [];
    this.dummy = new THREE.Object3D();
  }

  buildHairs() {
    const MAX = 500;
    this.hairs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 1, 0.035), lambert(0x5e3b26), MAX);
    this.hairs.count = 0;
    this.hairs.frustumCulled = false;
    this.scene.add(this.hairs);
  }

  // ---------- setup ----------
  setLevel({ mode, zits, skin, rainbow, gore }) {
    this.mode = mode;
    this.zits = zits;
    this.rainbow = rainbow; this.gore = gore;
    this.skinColor = C(skin);
    this.views.forEach((v) => this.scene.remove(v.group));
    this.views = zits.map((z) => this.makeView(z));
    this.parts.length = 0;
    this.springs.forEach((s) => this.scene.remove(s.group)); this.springs = [];
    const sec = mode === 'section';
    this.skin.visible = !sec;
    this.section.visible = sec;
    this.scene.background = C(sec ? 0x0d1a1c : mode === 'perspective' ? 0x1b0f26 : 0x150a14);
    this.scene.fog = mode === 'perspective' ? new THREE.Fog(0x1b0f26, 7, 17) : null;
    this.camera.fov = sec ? 30 : mode === 'perspective' ? 50 : 40;
    this.placeHairs();
    this.frame(true);
  }

  makeView(z) {
    const d = z.def, r = d.radius;
    const group = new THREE.Group();
    const v = { group, z };
    if (d.head === 'black') {
      v.head = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.34, 0.12, 7), lambert(PAL.black));
    } else {
      v.headMat = lambert(PAL.pus.clone(), { emissive: 0x2a2000 });
      v.head = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.36, 1), v.headMat);
    }
    group.add(v.head);
    const eyeM = lambert(0x111111), whiteM = lambert(0xffffff);
    if (d.face === 'shy') {
      v.eyes = [-1, 1].map((s) => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.08), eyeM); e.userData.s = s; v.head.add(e); return e; });
      v.blush = [-1, 1].map((s) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.04), lambert(0xff6f91)); b.userData.s = s; v.head.add(b); return b; });
    }
    if (d.face === 'boss') {
      v.face = new THREE.Group();
      v.bossEyes = [-1, 1].map((s) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.1), whiteM);
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.06), eyeM);
        p.position.z = 0.06; w.add(p); w.position.set(s * r * 0.3, 0, 0);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.1), eyeM);
        brow.position.set(s * r * 0.3, 0.24, 0.02); brow.rotation.z = -s * 0.45;
        v.face.add(w, brow);
        w.userData.p = p;
        return w;
      });
      v.mouth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.1), lambert(0x3a0a12));
      v.mouth.position.set(0, -0.36, 0.1);
      v.face.add(v.mouth);
      group.add(v.face);
    }
    if (d.hair) {
      v.curl = new THREE.Mesh(new THREE.TorusGeometry(r * 0.42, 0.045, 3, 14, Math.PI * 1.6), lambert(PAL.hair));
      v.curl.rotation.x = -Math.PI / 2;
      group.add(v.curl);
    }
    this.scene.add(group);
    return v;
  }

  placeHairs() {
    const persp = this.mode === 'perspective';
    const count = this.mode === 'section' ? 0 : persp ? 260 : 45;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    let k = 0, guard = 0;
    while (k < count && guard++ < count * 6) {
      const x = (Math.random() - 0.5) * (persp ? 15 : 12), z = (Math.random() - 0.5) * (persp ? 15 : 9);
      if (this.zits.some((zz) => Math.hypot(zz.x - x, zz.z - z) < zz.def.radius + 0.5)) continue;
      const len = persp ? 0.35 + Math.random() * 0.6 : 0.18 + Math.random() * 0.22;
      const lean = persp ? 0.35 : 1.25;
      e.set((Math.random() - 0.5) * lean, Math.random() * 6, (Math.random() - 0.5) * lean + (persp ? 0 : 1.1));
      q.setFromEuler(e);
      s.set(1, len, 1);
      p.set(x, this.hills(x, z), z);
      const off = new THREE.Vector3(0, len / 2, 0).applyQuaternion(q);
      p.add(off);
      m.compose(p, q, s);
      this.hairs.setMatrixAt(k++, m);
    }
    this.hairs.count = k;
    this.hairs.instanceMatrix.needsUpdate = true;
  }

  // ---------- camera ----------
  setAspect(a) { if (!isFinite(a) || a <= 0) return; this.aspect = a; this.camera.aspect = a; this.camera.updateProjectionMatrix(); this.frame(false); }

  frame(snap) {
    const cam = this.camera;
    const tanH = Math.tan((cam.fov * Math.PI) / 360);
    let ex = 1, ez = 1;
    const m = this.mode === 'section' ? 0.9 : 0.55;
    this.zits.forEach((z) => { ex = Math.max(ex, Math.abs(z.x) + z.def.radius + m); ez = Math.max(ez, Math.abs(z.z) + z.def.radius + m); });
    if (this.mode === 'section') {
      const minA = Math.min(1, this.aspect);
      const half = Math.max(ex, 2.9);
      const dist = Math.max(half / (tanH * this.aspect * 0.75), 3.0 / (tanH * 0.75 * minA)) ;
      this.camTargetLook.set(0, -1.35, -0.4);
      this.camTargetPos.set(0, -1.35 + dist * 0.2, dist);
    } else if (this.mode === 'perspective') {
      const dist = Math.min(13, Math.max(8.2, (ex + 0.6) / (tanH * this.aspect)));
      // keep the fog behind the boss however far the camera has to sit
      if (this.scene.fog) { this.scene.fog.near = dist * 0.85; this.scene.fog.far = dist * 2.1; }
      this.camTargetLook.set(0, 0.7, 0);
      this.camTargetPos.set(0, dist * 0.6, dist * 0.8);
    } else {
      const dist = Math.max(6.2, ez / tanH, ex / (tanH * this.aspect)) * 1.05;
      this.camTargetLook.set(0, 0, 0.2);
      this.camTargetPos.set(0, dist * 0.9, dist * 0.44);
    }
    if (snap) { this.camPos.copy(this.camTargetPos); this.camLook.copy(this.camTargetLook); }
  }

  // ---------- surface model ----------
  hills(x, z) {
    if (this.mode !== 'perspective') return 0;
    return 0.38 * Math.sin(x * 0.42 + 0.6) * Math.cos(z * 0.31) + 0.22 * Math.sin(z * 0.23 + 1.3) + 0.15 * Math.cos(x * 0.9 - z * 0.4);
  }

  amp(z, isT, S) {
    const d = z.def, r = d.radius;
    if (z.popped) return r * 0.06 * Math.max(0.3, 1 - z.popT * 0.3);
    let a = r * (d.head === 'late' ? 0.62 : 0.52) * (0.8 + 0.4 * z.p) * (1 + z.chamber * 0.08);
    if (isT) a *= 1 + 0.55 * S;
    a *= 1 - z.retreat * 0.45;
    if (d.head === 'black') a *= 0.5;
    return a;
  }

  surfaceAt(x, z, S) {
    let h = this.hills(x, z);
    for (const zz of this.zits) {
      const r = zz.def.radius;
      const d2 = ((x - zz.x) ** 2 + (z - zz.z) ** 2) / (r * r);
      if (d2 < 7) h += this.amp(zz, zz === this.target, S) * Math.exp(-d2 * 1.8);
    }
    return h;
  }

  // ---------- picking ----------
  project(x, y, z, w, h) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }

  zitScreen(z, w, h) {
    const y = this.mode === 'section' ? 0.1 : this.hills(z.x, z.z) + this.amp(z, false, 0);
    const zz = this.mode === 'section' ? -0.2 : z.z;
    const c = this.project(z.x, y, zz, w, h);
    const e = this.project(z.x + z.def.radius, y, zz, w, h);
    return { x: c.x, y: c.y, r: Math.max(12, Math.hypot(e.x - c.x, e.y - c.y)) };
  }

  pick(sx, sy, w, h) {
    let best = null, bd = Infinity;
    for (const z of this.zits) {
      if (z.popped) continue;
      const s = this.zitScreen(z, w, h);
      const d = Math.hypot(s.x - sx, s.y - sy) - s.r;
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }

  groundPoint(sx, sy, w, h) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / w) * 2 - 1, -(sy / h) * 2 + 1), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, out) ? out : null;
  }

  // ---------- per-frame ----------
  update(dt, t, st) {
    // st: { target, S, P, hover:{x,z}|null, pain }
    this.target = st.target;
    const S = st.S, P = st.P;
    this.engage += ((st.target && (st.S > 0.02 || st.P > 0.02 || st.armed) ? 1 : 0) - this.engage) * Math.min(1, dt * 8);
    this.updateFingers(dt, t, st);
    if (this.mode === 'section') this.updateSection(t, S, P);
    else this.updateSkin(t, S, P);
    this.updateViews(dt, t, S, P);
    this.updateParticles(dt);
    this.updateSprings(dt);
    // camera
    if (!isFinite(this.camPos.y)) this.camPos.copy(this.camTargetPos);
    this.camPos.lerp(this.camTargetPos, Math.min(1, dt * 3));
    this.camLook.lerp(this.camTargetLook, Math.min(1, dt * 3));
    this.camera.position.copy(this.camPos);
    if (this.mode === 'perspective') {
      this.camera.position.x += Math.sin(t * 0.25) * 0.35;
      this.camera.position.y += Math.sin(t * 0.4) * 0.1;
    }
    if (st.orbit) {
      const a = t * 0.15;
      const r = Math.hypot(this.camPos.x, this.camPos.z);
      this.camera.position.set(Math.sin(a) * r, this.camPos.y, Math.cos(a) * r);
    }
    if (this.shake > 0) {
      const s = this.shake * 0.12;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 3);
    }
    this.camera.lookAt(this.camLook);
  }

  updateFingers(dt, t, st) {
    const z = st.target;
    let cx, cz, ang, sep, press, lift;
    const sec = this.mode === 'section';
    if (z) {
      const r = z.def.radius;
      cx = z.x; cz = sec ? -0.75 : z.z;
      ang = sec ? 0 : z.angle;
      sep = (r * 1.7 + 0.1) * (1 - st.S) + 0.14;
      this.gapReq = st.req ? (r * 1.7 + 0.1) * (1 - st.req.sReq) + 0.14 : null;
      this.gapFinal = (r * 1.7 + 0.1) * (1 - z.def.sMax + 0.03) + 0.14;
      press = st.P;
      lift = (1 - this.engage) * 0.6;
    } else if (st.hover) {
      cx = st.hover.x; cz = sec ? -0.75 : st.hover.z; ang = 0; sep = 0.7; press = 0; lift = 0.6;
    } else {
      cx = 0; cz = 0; ang = 0; sep = 1.2; press = 0; lift = 3;
    }
    const scale = z ? Math.min(1, Math.max(0.55, z.def.radius * 1.05)) : 0.6;
    const f = this._fs || (this._fs = { cx, cz, ang, sep, press, lift, scale });
    f.scale += (scale - f.scale) * Math.min(1, dt * 6);
    const k = Math.min(1, dt * 14);
    f.cx += (cx - f.cx) * k; f.cz += (cz - f.cz) * k; f.ang += (ang - f.ang) * k;
    f.sep += (sep - f.sep) * k; f.press += (press - f.press) * k; f.lift += (lift - f.lift) * Math.min(1, dt * 10);
    const dx = Math.cos(f.ang), dz = -Math.sin(f.ang);
    this.fingers.forEach((fg, i) => {
      const s = i === 0 ? -1 : 1;
      const x = f.cx + dx * f.sep * s, zz = f.cz + dz * f.sep * s;
      const ground = sec ? this.secSurface(x) : this.surfaceAt(x, zz, st.S);
      const dip = f.press * 0.22 + 0.02;
      this.tips[i].set(x, ground - dip * (1 - f.lift), zz);
      fg.root.position.set(x, ground - dip * (1 - f.lift) + f.lift + Math.sin(t * 3 + i) * 0.03 * f.lift, zz);
      fg.root.rotation.y = f.ang + (s < 0 ? Math.PI : 0);
      fg.root.scale.setScalar(f.scale);
      fg.arm.rotation.z = 0.42 - f.press * 0.12;
      fg.root.visible = f.lift < 2.5;
    });
    this.fState = f;
    this.updateMarkers(st, f, sec);
  }

  updateSkin(t, S, P) {
    const V = (N + 1) * (N + 1);
    const pos = this.skin.geometry.attributes.position.array;
    const col = this.skin.geometry.attributes.color.array;
    const H = this.sH, R = this.sR, U = this.sPus;
    const persp = this.mode === 'perspective';
    for (let i = 0; i < V; i++) {
      H[i] = this.sNoise[i] * 0.035 + (persp ? this.hills(this.sX[i], this.sZ[i]) : 0);
      R[i] = 0; U[i] = 0;
    }
    const step = SIZE / N;
    const box = (x, z, rad, fn) => {
      const x0 = Math.max(0, Math.floor((x - rad + SIZE / 2) / step)), x1 = Math.min(N, Math.ceil((x + rad + SIZE / 2) / step));
      const z0 = Math.max(0, Math.floor((z - rad + SIZE / 2) / step)), z1 = Math.min(N, Math.ceil((z + rad + SIZE / 2) / step));
      for (let iy = z0; iy <= z1; iy++) for (let ix = x0; ix <= x1; ix++) fn(iy * (N + 1) + ix);
    };
    for (const z of this.zits) {
      const r = z.def.radius, isT = z === this.target;
      const a = this.amp(z, isT, S);
      const redBase = z.popped ? 0.55 * Math.max(0.3, 1 - z.popT * 0.08) : 0.45 + 0.45 * z.red + 0.15 * z.p + (z.def.head === 'late' ? 0.2 : 0) - (z.def.head === 'black' ? 0.3 : 0);
      const halo = z.popped ? 2.4 : 1.1;
      box(z.x, z.z, r * 2.7, (i) => {
        const d2 = ((this.sX[i] - z.x) ** 2 + (this.sZ[i] - z.z) ** 2) / (r * r);
        H[i] += a * Math.exp(-d2 * 1.8) - (z.popped ? r * 0.08 * Math.exp(-d2 * 7) : 0);
        R[i] = Math.max(R[i], redBase * Math.exp(-d2 * halo));
      });
    }
    // fingertips push the skin down, and bunch it toward the zit
    if (this.engage > 0.05) {
      const dip = (this.fState.press * 0.22 + 0.03) * this.engage * (1 - Math.min(1, this.fState.lift));
      for (const tp of this.tips) {
        box(tp.x, tp.z, 0.7, (i) => {
          const d2 = ((this.sX[i] - tp.x) ** 2 + (this.sZ[i] - tp.z) ** 2) / 0.09;
          const w = Math.exp(-d2);
          H[i] -= dip * w;
          R[i] = Math.max(R[i], this.fState.press * 0.25 * w * this.engage);
        });
      }
    }
    const base = this.skinColor, red = PAL.inflamed;
    for (let i = 0; i < V; i++) {
      pos[i * 3 + 1] = H[i];
      const n = 0.9 + this.sNoise[i] * 0.16;
      tmpC.copy(base).lerp(red, Math.min(0.95, R[i] * 1.25));
      if (this.sPore[i]) tmpC.multiplyScalar(0.72);
      col[i * 3] = tmpC.r * n; col[i * 3 + 1] = tmpC.g * n; col[i * 3 + 2] = tmpC.b * n;
    }
    this.skin.geometry.attributes.position.needsUpdate = true;
    this.skin.geometry.attributes.color.needsUpdate = true;
    this.skin.geometry.computeBoundingSphere();
  }

  // section surface height at x (on the cut, z=0)
  secSurface(x) {
    let h = 0;
    for (const z of this.zits) {
      const r = z.def.radius;
      const d2 = ((x - z.x) ** 2) / (r * r);
      if (d2 < 9) h += this.amp(z, z === this.target, this.sqS || 0) * 0.8 * Math.exp(-d2 * 1.8);
    }
    return h;
  }

  updateSection(t, S, P) {
    this.sqS = S;
    const pos = this.cut.geometry.attributes.position.array;
    const col = this.cut.geometry.attributes.color.array;
    const V = (SX + 1) * (SY + 1);
    const press = this.engage * (this.fState.press * 0.25 + 0.03) * (1 - Math.min(1, this.fState.lift));
    const tips = this.tips;
    // structure parameters for each zit
    const zs = this.zits.map((z) => {
      const r = z.def.radius, isT = z === this.target;
      const deep = 0.55 + r * 1.5 + (z.def.head === 'late' ? 0.6 : 0);
      const sacY = z.popped ? deep : deep - (deep - 0.22 - r * 0.22) * Math.pow(z.p, 0.8);
      const sq = isT ? S : 0;
      return {
        z, r, deep, sacY,
        ax: r * 0.68 * (1 - 0.3 * sq) * (z.popped ? 0.0001 : 1),
        ay: r * 0.52 * (1 + 0.35 * sq) * (z.popped ? 0.0001 : 1),
        rim: 0.08 + z.red * 0.12 + (z.def.head === 'late' ? 0.06 : 0),
        black: z.def.head === 'black',
      };
    });
    const prof = new Float32Array(SX + 1);
    for (let ix = 0; ix <= SX; ix++) {
      const x = this.cX[ix];
      let h = this.secSurface(x);
      for (const tp of tips) h -= press * Math.exp(-((x - tp.x) ** 2) / 0.12);
      prof[ix] = h;
    }
    const sk = this.skinColor;
    for (let i = 0; i < V; i++) {
      const ix = i % (SX + 1);
      const x = this.cX[i], u = this.cU[i];
      pos[i * 3 + 1] = -u + prof[ix] * Math.exp(-u * 0.7);
      // ---- layers
      let c;
      if (u < 0.07) c = tmpC.copy(PAL.corneum);
      else if (u < 0.38) {
        c = tmpC.copy(sk).multiplyScalar(0.95 - u * 0.4);
        if (u > 0.32 && hash(Math.floor(x * 14), 3) > 0.6) c.lerp(PAL.melanin, 0.7);
      } else if (u < 2.3) {
        c = tmpC.copy(PAL.dermis).lerp(PAL.dermisDeep, (u - 0.38) / 2);
        const wav = Math.sin(x * 9 + Math.sin(u * 6 + x) * 2 + u * 3);
        if (wav > 0.85) c.lerp(PAL.collagen, 0.6);
        // capillary loops
        if (u < 0.75 && Math.abs(Math.sin(x * 3.1)) > 0.97) c.lerp(PAL.artery, 0.7);
        if (Math.abs(u - (1.95 + 0.08 * Math.sin(x * 1.3))) < 0.06) c.copy(PAL.artery);
        if (Math.abs(u - (2.12 + 0.1 * Math.sin(x * 1.1 + 2))) < 0.05) c.copy(PAL.vein);
      } else {
        // fat lobules
        const gx = x * 2.2, gy = u * 2.4;
        const cx = Math.floor(gx), cy = Math.floor(gy);
        const fx = gx - cx - 0.5 - (hash(cx, cy) - 0.5) * 0.3, fy = gy - cy - 0.5;
        const d = Math.hypot(fx, fy);
        c = tmpC.copy(PAL.fat).lerp(PAL.fatEdge, sstep(0.3, 0.48, d));
      }
      // ---- zit structures
      for (const s of zs) {
        const dx = x - s.z.x;
        if (Math.abs(dx) > s.r * 1.8) continue;
        // follicle channel + hair shaft
        const fw = 0.07 + (s.z.popped ? 0.04 : 0);
        if (u < s.deep + 0.3 && Math.abs(dx) < fw) c.lerp(PAL.follicle, 0.8);
        if (u < s.deep + 0.2 && Math.abs(dx - 0.015) < 0.022 && !(s.z.def.hair && s.z.popped)) c.copy(PAL.hair);
        // sebaceous gland lobes
        for (const sgn of [-1, 1]) {
          const gd = Math.hypot((dx - sgn * 0.22) / 0.16, (u - (s.deep * 0.55 + 0.2)) / 0.12);
          if (gd < 1) c.lerp(PAL.gland, 0.85);
        }
        // the sac
        if (!s.z.popped) {
          const ed = Math.hypot(dx / s.ax, (u - s.sacY) / s.ay);
          if (ed < 1 + s.rim / s.r * 2) {
            if (ed < 1) {
              if (s.black) c.copy(PAL.black).lerp(PAL.pusDeep, 1 - ed);
              else {
                c.copy(PAL.pusDeep).lerp(PAL.pus, 1 - ed);
                if (this.rainbow) c.offsetHSL(((t * 0.3 + ed) % 1), 0.3, 0);
              }
            } else c.lerp(PAL.inflamed, 0.85);
          }
          // channel to surface fills with pus as it rises
          if (u < s.sacY && Math.abs(dx) < 0.06 * (0.5 + s.z.p)) c.copy(s.black ? PAL.black : PAL.pus);
          // inflammation halo in dermis
          const hd = Math.hypot(dx / (s.ax * 2.2), (u - s.sacY) / (s.ay * 2.4));
          if (hd < 1) c.lerp(PAL.inflamed, (1 - hd) * (0.25 + s.z.red * 0.4));
        } else {
          const ed = Math.hypot(dx / (s.r * 0.35), (u - s.deep * 0.7) / (s.r * 0.4));
          if (ed < 1) c.lerp(PAL.blood, 0.35 * (1 - ed));
        }
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    this.cut.geometry.attributes.position.needsUpdate = true;
    this.cut.geometry.attributes.color.needsUpdate = true;
    this.cut.geometry.computeBoundingSphere();

    // top strip
    const tp = this.strip.geometry.attributes.position.array;
    const tc = this.strip.geometry.attributes.color.array;
    const TV = (SX + 1) * (STRIP + 1);
    for (let i = 0; i < TV; i++) {
      const ix = i % (SX + 1), iz = Math.floor(i / (SX + 1));
      const x = tp[i * 3], zz = tp[i * 3 + 2];
      let h = 0, red = 0, pus = 0;
      for (const s of zs) {
        const r = s.r;
        const d2 = ((x - s.z.x) ** 2 + zz * zz) / (r * r);
        if (d2 > 9) continue;
        h += this.amp(s.z, s.z === this.target, S) * 0.8 * Math.exp(-d2 * 1.8);
        red = Math.max(red, (s.z.popped ? 0.4 : 0.3 + s.z.red * 0.5 + (s.z.def.head === 'late' ? 0.25 : 0)) * Math.exp(-d2 * 0.9));
        if (!s.z.popped && d2 < 0.05 + s.z.p * 0.08 && s.z.def.head !== 'late') pus = 1;
        if (!s.z.popped && s.z.def.head === 'late' && s.z.p > 0.5 && d2 < (s.z.p - 0.5) * 0.25) pus = 1;
      }
      for (const t2 of tips) h -= press * Math.exp(-((x - t2.x) ** 2 + (zz - t2.z) ** 2) / 0.12);
      tp[i * 3 + 1] = iz === 0 ? prof[ix] : h;
      const n = 0.9 + hash(ix, iz) * 0.12;
      tmpC.copy(sk).lerp(PAL.inflamed, Math.min(0.9, red));
      if (pus) tmpC.copy(this.zits.find((q) => q.def.head === 'black' && Math.abs(q.x - x) < q.def.radius * 0.4) ? PAL.black : PAL.pus);
      if (hash(ix * 3.3, iz * 9.1) > 0.97) tmpC.multiplyScalar(0.75);
      tc[i * 3] = tmpC.r * n; tc[i * 3 + 1] = tmpC.g * n; tc[i * 3 + 2] = tmpC.b * n;
    }
    this.strip.geometry.attributes.position.needsUpdate = true;
    this.strip.geometry.attributes.color.needsUpdate = true;
    this.strip.geometry.computeBoundingSphere();
  }

  updateViews(dt, t, S, P) {
    const sec = this.mode === 'section';
    for (const v of this.views) {
      const z = v.z, d = z.def, r = d.radius, isT = z === this.target;
      v.group.visible = !z.popped && !sec;
      if (sec) continue;
      const a = this.amp(z, isT, S);
      const base = this.hills(z.x, z.z);
      const jitter = z.shake * 0.04;
      v.group.position.set(z.x + (Math.random() - 0.5) * jitter, base, z.z + (Math.random() - 0.5) * jitter);
      v.group.rotation.y = z.angle;
      let hs;
      if (d.head === 'late') hs = sstep(0.4, 0.85, z.p) * 1.1 + 0.05;
      else hs = (0.78 + 0.5 * z.p) * (1 - z.retreat * 0.5);
      const sq = isT ? S : 0;
      if (d.head === 'black') {
        v.head.scale.set(1 - sq * 0.2, 1 + z.p * 2, 1);
        v.head.position.y = a + 0.02 + z.p * 0.06;
      } else {
        v.head.scale.set(hs * (1 - sq * 0.3), hs * (0.8 + sq * 0.5 + z.p * 0.2), hs);
        v.head.position.y = a - r * 0.08 * hs;
        if (v.headMat) {
          if (this.rainbow) v.headMat.color.setHSL((t * 0.25 + z.seed) % 1, 0.9, 0.7);
          else v.headMat.color.copy(PAL.pus).lerp(PAL.pusDeep, z.p * 0.5);
          v.headMat.emissive.setRGB(0.15 * z.p, 0.12 * z.p, 0);
        }
      }
      if (v.eyes) {
        const look = isT ? 0.4 * Math.sin(t * 2) + 0.5 : 0;
        const squint = z.retreat > 0.2;
        v.eyes.forEach((e) => {
          e.position.set(e.userData.s * r * 0.11 + look * 0.03 * r, r * 0.27, r * 0.12);
          e.scale.set(1, squint ? 0.3 : 1, 1);
        });
        v.blush.forEach((b) => { b.position.set(b.userData.s * r * 0.2, r * 0.22, r * 0.18); b.visible = isT; });
      }
      if (v.face) {
        const fy = a * 0.5;
        v.face.position.set(0, fy, r * 0.66);
        v.face.rotation.x = -0.5;
        v.face.rotation.y = -z.angle;
        const rage = Math.min(1, z.red + z.chamber * 0.3);
        v.bossEyes.forEach((e, i) => {
          e.userData.p.position.x = Math.sin(t * 1.3) * 0.08;
          e.scale.y = 1 - rage * 0.4 + (Math.sin(t * 0.7 + i) > 0.97 ? -0.9 : 0);
        });
        v.mouth.scale.set(1 + rage * 0.5, 1 + z.lastOver * 8 + Math.max(0, Math.sin(t * 2)) * 0.3, 1);
      }
      if (v.curl) {
        v.curl.position.y = a * 0.55;
        v.curl.rotation.z = t * 0.3;
        v.curl.scale.setScalar(1 - z.p * 0.4);
      }
    }
  }

  // ---------- particles ----------
  emitPop(z, cleanliness) {
    const d = z.def, r = d.radius;
    const sec = this.mode === 'section';
    const top = sec ? this.secSurface(z.x) + 0.05 : this.hills(z.x, z.z) + this.amp(z, true, 0.6) + 0.05;
    const origin = new THREE.Vector3(z.x, top, sec ? -0.1 : z.z);
    const goreMul = [0.35, 1, 2.2][this.gore];
    const n = Math.round((d.plug ? 18 : 60 + d.spray * 90) * goreMul);
    const bloodShare = Math.max(0, 0.5 - cleanliness * 0.5) * (this.gore === 0 ? 0 : 1);
    for (let i = 0; i < n && this.parts.length < this.pMax; i++) {
      const up = 3 + Math.random() * 4 * (0.6 + d.spray * 0.4);
      const spread = 2.2 + d.spray * 0.8;
      let col;
      if (Math.random() < bloodShare * 0.4) col = PAL.blood.clone();
      else if (this.rainbow) col = new THREE.Color().setHSL(Math.random(), 0.9, 0.65);
      else col = (Math.random() < 0.3 ? PAL.pusDeep : PAL.pus).clone();
      if (d.plug && i < 4) col = PAL.black.clone();
      const v = new THREE.Vector3((Math.random() - 0.5) * spread, up, (Math.random() - 0.5) * spread);
      if (sec) v.z = Math.random() < 0.25 ? 2 + Math.random() * 4 : (Math.random() - 0.5) * 1.5;
      else if (this.mode === 'perspective') v.z += 1.2 + Math.random() * 2;
      this.parts.push({
        p: origin.clone(), v, col, life: 6 + Math.random() * 3, stuck: false,
        s: 0.08 + Math.random() * 0.14 * (d.plug ? 1.5 : 1), mirror: Math.random() < [0, 0.05, 0.13][this.gore],
      });
      const q = this.parts[this.parts.length - 1];
      if (q.mirror) { q.v.y = 11 + Math.random() * 6; if (!sec) { q.v.x *= 0.5; q.v.z *= 0.5; } }
    }
    if (d.hair) this.spawnHair(origin);
    this.shake = Math.min(1.2, 0.35 + d.spray * 0.25);
  }

  spawnHair(origin) {
    const group = new THREE.Group();
    const m = lambert(PAL.hair);
    const segs = [];
    for (let i = 0; i < 22; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.06), m);
      group.add(b); segs.push(b);
    }
    group.position.copy(origin);
    this.scene.add(group);
    this.springs.push({ group, segs, t: 0 });
  }

  updateSprings(dt) {
    for (const s of this.springs) {
      s.t += dt;
      const grow = Math.min(1, s.t * 1.6);
      s.segs.forEach((b, i) => {
        const k = i / s.segs.length;
        const vis = k < grow;
        b.visible = vis;
        const yy = k * 2.6 * grow;
        b.position.set(Math.sin(k * 9 + s.t * 6) * 0.15 * k, yy, Math.cos(k * 7 + s.t * 5) * 0.12 * k);
        b.rotation.z = Math.sin(k * 9 + s.t * 6) * 0.6;
      });
    }
  }

  updateParticles(dt) {
    const sec = this.mode === 'section';
    const dm = this.dummy;
    const parts = this.parts;
    let w = 0;
    const camY = this.camera.position.y;
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i];
      q.life -= dt;
      if (q.life <= 0) continue;
      if (!q.stuck) {
        q.v.y -= 14 * dt;
        q.v.multiplyScalar(1 - dt * 0.4);
        q.p.addScaledVector(q.v, dt);
        const ground = sec ? (q.p.z < 0 && q.p.z > -STRIPD ? this.secSurface(q.p.x) : -99) : this.surfaceAt(q.p.x, q.p.z, 0);
        if (q.p.y < ground && q.v.y < 0) {
          q.p.y = ground + 0.01; q.stuck = true; q.v.set(0, 0, 0); q.life = Math.min(q.life, 4);
        }
        // the mirror (or microscope lens) is where the camera is
        const hitMirror = q.mirror && q.v.y > 0 && (sec ? q.p.z > 2.5 : q.p.y > camY * 0.3);
        if (hitMirror && this.onSplat) {
          const v = q.p.clone().project(this.camera);
          if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) this.onSplat((v.x * 0.5 + 0.5), (-v.y * 0.5 + 0.5), q.s * 6, q.col);
          continue;
        }
        if (q.p.y < -10) continue;
      }
      parts[w++] = q;
      const s = q.stuck ? q.s * 1.4 * Math.min(1, q.life) : q.s;
      dm.position.copy(q.p);
      dm.scale.set(s, q.stuck ? s * 0.3 : s, s);
      dm.rotation.set(0, 0, 0);
      dm.updateMatrix();
      this.pm.setMatrixAt(w - 1, dm.matrix);
      this.pm.setColorAt(w - 1, q.col);
    }
    parts.length = w;
    this.pm.count = w;
    this.pm.instanceMatrix.needsUpdate = true;
    if (this.pm.instanceColor) this.pm.instanceColor.needsUpdate = true;
  }
}
