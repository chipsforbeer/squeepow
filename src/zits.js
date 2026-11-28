// Zit taxonomy and the (scientifically unaccredited) squeeze physics.
//
// Every zit has a "progress" p in [0,1]: how far the core has travelled toward
// the surface. p reaches 1 → POP. Progress only happens when the player's
// squeeze (S, how close the fingers are) and pressure (P, how hard they push)
// sit inside the zit's requirements for its *current* progress. Requirements
// move as p grows, so a hard zit wants a gentle start and a firm finish.
// Pushing above the pressure band still works (brute force is faster) but it
// hurts, and pain is the one resource you cannot buy back.

export const ZIT_TYPES = {
  rookie: {
    name: 'Rookie Whitehead',
    blurb: 'Practically begging to be popped.',
    radius: 0.55, head: 'white', diff: 1,
    pMin: 0.10, pMax: 0.32, curve: 1.0, tol: 0.24,
    sMin: 0.12, sMax: 0.42,
    sens: 0.35, speed: 0.62, regress: 0.04,
    spray: 0.7, points: 100,
  },
  blackhead: {
    name: 'Blackheadus Maximus',
    blurb: 'Low pain. Needs a deep, committed squeeze.',
    radius: 0.42, head: 'black', diff: 1.6,
    pMin: 0.22, pMax: 0.45, curve: 1.0, tol: 0.2,
    sMin: 0.45, sMax: 0.85,
    sens: 0.22, speed: 0.5, regress: 0.06,
    spray: 0.25, points: 150, plug: true,
  },
  pustule: {
    name: 'The Yellow Volcano',
    blurb: 'Big. Ripe. Aim away from the mirror.',
    radius: 0.78, head: 'white', diff: 2.2,
    pMin: 0.16, pMax: 0.55, curve: 1.3, tol: 0.16,
    sMin: 0.25, sMax: 0.62,
    sens: 0.75, speed: 0.4, regress: 0.05,
    spray: 1.5, points: 250,
  },
  papule: {
    name: 'Angry Red Bump',
    blurb: 'No head yet. Extremely judgmental. Go slow.',
    radius: 0.66, head: 'late', diff: 3,
    pMin: 0.08, pMax: 0.55, curve: 2.0, tol: 0.11,
    sMin: 0.3, sMax: 0.7,
    sens: 1.5, speed: 0.34, regress: 0.07,
    spray: 0.8, points: 350,
  },
  ingrown: {
    name: 'Ingrown Hairbert',
    blurb: 'There is a hair in there. It wants out. Badly.',
    radius: 0.52, head: 'white', diff: 3.2, hair: true,
    pMin: 0.25, pMax: 0.6, curve: 1.2, tol: 0.14,
    sMin: 0.55, sMax: 0.9,
    sens: 0.8, speed: 0.36, regress: 0.05,
    spray: 0.5, points: 320,
  },
  shy: {
    name: 'Shy Guy',
    blurb: 'Retreats if you push too hard. Be gentle. Be kind.',
    radius: 0.5, head: 'white', diff: 3.5, shy: true, face: 'shy',
    pMin: 0.2, pMax: 0.38, curve: 1.0, tol: 0.09,
    sMin: 0.3, sMax: 0.6,
    sens: 0.6, speed: 0.38, regress: 0.08,
    spray: 0.9, points: 380,
  },
  cyst: {
    name: 'The Deep State',
    blurb: 'Lives deep. Hurts deep. Low pressure first, then commit.',
    radius: 1.05, head: 'late', diff: 5,
    pMin: 0.06, pMax: 0.82, curve: 2.4, tol: 0.1,
    sMin: 0.25, sMax: 0.88,
    sens: 2.0, speed: 0.2, regress: 0.06,
    spray: 2.4, points: 700,
  },
  boss: {
    name: 'Mount Zitsuvius',
    blurb: 'Multiple chambers. Each one angrier than the last. Breathe between them.',
    radius: 1.7, head: 'late', diff: 8, face: 'boss', chambers: 3,
    pMin: 0.1, pMax: 0.62, curve: 1.6, tol: 0.18,
    sMin: 0.25, sMax: 0.7,
    sens: 0.85, speed: 0.32, regress: 0.02,
    spray: 4, points: 2000,
  },
};

// Level at which each zit species first appears (candy-crush style unlocks).
export const UNLOCKS = { rookie: 1, blackhead: 3, pustule: 6, papule: 8, ingrown: 12, shy: 15, cyst: 18, boss: 10 };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Per-level tuning: tighter tolerances, touchier skin as levels climb.
export function tuneDef(type, level, extraHard = 0) {
  const base = ZIT_TYPES[type];
  const k = Math.min(1, (level - 1) / 90) + extraHard;
  return {
    ...base,
    type,
    tol: base.tol * (1 - 0.35 * k),
    sens: base.sens * (1 + 0.6 * k),
    speed: base.speed * (1 - 0.15 * k),
    pMax: Math.min(0.95, base.pMax + 0.08 * k),
    // the first boss is a warm-up: two chambers, later ones get three
    chambers: type === 'boss' ? (level < 20 ? 2 : 3) : base.chambers,
  };
}

export function makeZit(def, x, z) {
  return {
    def, x, z,
    angle: (Math.random() - 0.5) * 1.2,
    p: 0, popped: false, popT: 0,
    chamber: 0, chambers: def.chambers || 1,
    overTime: 0, workTime: 0,
    red: 0, shake: 0, retreat: 0,
    lastOver: 0, inBand: false,
    seed: Math.random() * 1000,
  };
}

// Current requirements for a zit (used by both the physics and the HUD).
export function requirements(z) {
  const d = z.def;
  const chamberBoost = z.chamber * 0.05;
  const req = Math.min(0.97, d.pMin + chamberBoost + (d.pMax - d.pMin) * Math.pow(z.p, d.curve));
  const tol = d.tol * (1 - z.chamber * 0.08);
  const sReq = Math.min(0.97, d.sMin + (d.sMax - d.sMin) * z.p + chamberBoost * 0.5);
  return { req, tol, lo: req - tol, hi: req + tol, sReq };
}

// One physics step for the targeted zit. Returns pain/sec and events.
export function stepZit(z, S, P, dt) {
  const d = z.def;
  if (z.grace > 0) {
    z.grace -= dt;
    z.retreat = 0; z.shake *= 0.85; z.lastOver = 0; z.inBand = false;
    return { pain: 0, over: 0, event: null, sq: 0, req: requirements(z), grace: true };
  }
  const r = requirements(z);
  const sq = smooth(r.sReq - 0.1, r.sReq, S);
  // The last stretch only happens with fingers at the zit's final squeeze distance.
  const gate = S >= d.sMax - 0.03;
  let pf;
  if (P < r.lo) pf = clamp01(1 - (r.lo - P) / (r.tol * 1.3)) * 0.3;
  else if (P <= r.hi) pf = 1;
  else pf = 1 + (P - r.hi) * 2.5; // brute force: faster, but...
  const over = Math.max(0, P - r.hi);
  const touching = S > 0.05 || P > 0.05;

  let rate = d.speed * sq * pf;
  if (d.shy && over > 0.02) {
    rate = -0.55 - over; // it hides
    z.retreat = Math.min(1, z.retreat + dt * 3);
  } else {
    z.retreat = Math.max(0, z.retreat - dt * 1.5);
  }
  if (!touching) rate = -d.regress * 0.5; // lifting to re-grip only costs a little
  z.p = clamp01(z.p + rate * dt);
  if (!gate && z.p > 0.9) { z.p = Math.min(z.p, 0.9); }
  z.needClose = !gate && z.p >= 0.88;

  if (touching) z.workTime += dt;
  if (over > 0) z.overTime += dt;
  z.lastOver = over;
  z.inBand = touching && P >= r.lo && P <= r.hi && sq > 0.6;
  z.red = Math.min(1, z.red + dt * (over * 3 + P * S * 0.15) - dt * 0.08);
  z.shake = over > 0 ? Math.min(1, over * 4) : z.shake * 0.85;

  // pain per second: overpressure hurts quadratically, plain pressure aches a bit
  const pain = touching ? d.sens * (over * 1.6 + over * over * 5 + 0.035 * P * (0.5 + S)) : 0;

  let event = null;
  if (z.p >= 1) {
    if (z.chamber + 1 < z.chambers) {
      z.chamber++;
      z.grace = 2; // a breather: re-grip without pain or lost progress
      z.p = 0.0;
      event = 'chamber';
    } else {
      z.popped = true;
      event = 'pop';
    }
  }
  return { pain, over, event, sq, req: r };
}

// How clean a pop was (0..1): share of working time spent not overpressuring.
export function cleanliness(z) {
  if (z.workTime <= 0) return 1;
  return clamp01(1 - z.overTime / z.workTime);
}
