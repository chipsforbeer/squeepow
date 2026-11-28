import { ZIT_TYPES, UNLOCKS, tuneDef } from './zits.js';

export const LEVEL_COUNT = 100;

export const WORLDS = [
  { name: 'The Forehead', sub: 'Gateway to greasiness', skin: 0xe8b08f, tint: '#3a1d3e' },
  { name: 'The T-Zone', sub: 'Oil country', skin: 0xdba07e, tint: '#1d2d4a' },
  { name: 'The Nose', sub: 'Blackhead Valley', skin: 0xe2a283, tint: '#2c1f4f' },
  { name: 'The Chin', sub: 'Where hormones go to party', skin: 0xc98b6a, tint: '#3d2316' },
  { name: 'The Back', sub: 'Uncharted. Unreachable. Unwashed.', skin: 0xd7a17f, tint: '#14323a' },
];

export function worldOf(n) { return WORLDS[Math.min(WORLDS.length - 1, Math.floor((n - 1) / 20))]; }

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hand-authored opening levels, then a seeded generator. The zit count does NOT
// climb with the level number; a difficulty budget does, with candy-crush
// style spikes every 5th level and a boss every 10th.
const AUTHORED = {
  1: { zits: ['rookie'], time: 30 },
  2: { zits: ['rookie', 'rookie'], time: 40 },
  3: { zits: ['blackhead'], time: 35 },
  4: { zits: ['rookie', 'blackhead'], time: 40, view: 'section' },
  5: { zits: ['rookie', 'rookie'], time: 25 },
  6: { zits: ['pustule'], time: 35 },
  7: { zits: ['pustule', 'rookie', 'blackhead'], time: 45 },
  8: { zits: ['papule'], time: 45 },
  9: { zits: ['rookie', 'rookie', 'rookie', 'rookie', 'rookie'], time: 40 },
  10: { zits: ['boss'], time: 75 },
  50: { zits: ['cyst', 'pustule', 'papule'], time: 42 },
};

export function difficultyOf(n) {
  const spike = n % 10 === 0 ? 4 : n % 5 === 4 ? 1.8 : 0;
  return 1 + n * 0.085 + spike;
}

export function levelDef(n) {
  const r = rng(n * 7919 + 13);
  const boss = n % 10 === 0;
  let zits, time, view;
  if (AUTHORED[n]) {
    ({ zits, time, view } = AUTHORED[n]);
  } else {
    const avail = Object.keys(ZIT_TYPES).filter((t) => t !== 'boss' && UNLOCKS[t] <= n);
    let budget = difficultyOf(n) + r() * 0.8;
    zits = [];
    if (boss) { zits.push('boss'); budget -= ZIT_TYPES.boss.diff + n * 0.03; }
    // sometimes one hard zit carries the whole level, sometimes a crowd of easy ones
    const style = r();
    const sorted = avail.slice().sort((a, b) => ZIT_TYPES[b].diff - ZIT_TYPES[a].diff);
    if (!boss && style < 0.3) {
      const hard = sorted.find((t) => ZIT_TYPES[t].diff <= budget) || sorted[sorted.length - 1];
      zits.push(hard); budget -= ZIT_TYPES[hard].diff;
    }
    let guard = 0;
    while (budget > 0.6 && zits.length < (boss ? 3 : 6) && guard++ < 40) {
      const fit = avail.filter((t) => ZIT_TYPES[t].diff <= budget + 0.4);
      if (!fit.length) break;
      // bias toward harder fitting types as the world progresses
      const pick = fit[Math.floor(Math.pow(r(), 0.7 + (n % 20) / 40) * fit.length)];
      zits.push(pick);
      budget -= ZIT_TYPES[pick].diff;
    }
    if (!zits.length) zits.push('rookie');
    const effort = zits.reduce((s, t) => s + (tuneDef(t, n).chambers || 1) / tuneDef(t, n).speed, 0);
    const slack = Math.max(1.3, 2.1 - n * 0.009);
    const breathers = zits.reduce((s, t) => s + ((tuneDef(t, n).chambers || 1) - 1) * 2.5, 0);
    time = Math.round(effort * slack + 3 + zits.length * 1.5 + breathers);
  }
  if (!view) view = boss ? 'perspective' : n >= 11 && r() < 0.2 ? 'section' : 'top';
  if (boss) view = 'perspective';
  // Newly unlocked species to announce on the intro card
  const fresh = Object.keys(UNLOCKS).filter((t) => UNLOCKS[t] === n);
  return { n, zits, time, view, boss, fresh, world: worldOf(n), seed: n * 31 + 7 };
}

// Spread normalized positions in [-1,1]^2 so zits don't overlap.
export function layoutZits(types, seed) {
  const r = rng(seed);
  const pts = [];
  const radii = types.map((t) => ZIT_TYPES[t].radius);
  types.forEach((t, i) => {
    if (types.length === 1) { pts.push([0, 0]); return; }
    let best = null, bestD = -1;
    for (let k = 0; k < 40; k++) {
      const c = [(r() * 2 - 1) * 0.85, (r() * 2 - 1) * 0.8];
      let dmin = 9;
      pts.forEach((q, j) => { dmin = Math.min(dmin, Math.hypot(c[0] - q[0], c[1] - q[1]) - (radii[i] + radii[j]) * 0.35); });
      if (dmin > bestD) { bestD = dmin; best = c; }
    }
    pts.push(best);
  });
  return pts;
}

export function sectionLayout(types) {
  const n = types.length;
  return types.map((t, i) => [n === 1 ? 0 : -0.8 + (1.6 * i) / (n - 1), 0]);
}

export function stars(result) {
  if (!result.won) return 0;
  let s = 1;
  if (result.timeFrac >= 0.3) s = 2;
  if (result.timeFrac >= 0.5 && result.maxPain < 0.7) s = 3;
  return s;
}
