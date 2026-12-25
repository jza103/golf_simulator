/* Normal Golf Game - ball physics port.
 * Pure functions, no DOM: used by the page and by the node checks.
 * Units: 1 world unit = 1 "yd" on the game HUD, seconds, mass 1. y is up.
 */
(function (root) {
'use strict';
const DT = 0.02, G = 4.81, R = 0.05, LIN_DAMP = 0.21, ANG_DAMP = 10, MAX_W = 50;
const CONTACT = 0.02;            // 2 x Unity contactOffset 0.01
const MAX_DEPEN = 0.1;           // Physics.defaultMaxDepenetrationVelocity

const SURF = ['Outer rough', 'Fairway', 'Green', 'Bunker', 'Rough', 'Dirt', 'Tee'];
const SURF_MAT = ['OuterRough', 'Fairway', 'Green', 'Bunker', 'Rough', 'Dirt', 'Tee'];
// friction (combine Max with the ball's 0) and effective bounciness against the ball
const MAT = {
  OuterRough: [1.8, 0.1], Fairway: [0.3, 0.3], Green: [0.2, 0.175], Bunker: [4.0, 0.05], Rough: [1.4, 0.2], Dirt: [1.4, 0.2], Tee: [0.3, 0.3],
  PuttPutt: [0.1, 0.175], 'Tree Trunk': [0.6, 1], Concrete: [0.6, 1], Metal: [0.6, 1], Wood: [0.6, 1], BulletProofGlass: [0.6, 1], Plastic: [0.6, 0.1],
  Default: [0.6, 0], Ball: [0.6, 1], Barrier: [1.4, 0.2]
};
const CLUBS = {
  Driver: { max: 14, loft: 15, balloon: 2.0, sand: .70, grass: .80, spinMul: 1.0, spinMax: .40, angMax: 35, chaos: 1.0, turn: 3, rob: 0, robH: 1, delay: .75, listed: 280, accel: .465, fric: 3.9, vmax: 35, sample: .4, powerMult: .75, wiggle: [.2, .07, .5, .4], hardSpin: 1 },
  Hybrid: { max: 13, loft: 22, balloon: 0.5, sand: .75, grass: .80, spinMul: 0.9, spinMax: .40, angMax: 35, chaos: 1.0, turn: 3, rob: 0, robH: 1, delay: .75, listed: 220, accel: .40, fric: 3.9, vmax: 33, sample: .4, powerMult: .75, wiggle: [.21, .13, .5, .16], hardSpin: 1 },
  Iron: { max: 12, loft: 36, balloon: 0, sand: .80, grass: .90, spinMul: 0.8, spinMax: .40, angMax: 35, chaos: 1.0, turn: 3, rob: .2, robH: 30, delay: .75, listed: 180, accel: .34, fric: 4, vmax: 30, sample: .5, powerMult: .8, wiggle: [.24, .2, .75, .2], hardSpin: 1 },
  Wedge: { max: 8, loft: 50, balloon: 0, sand: .85, grass: .925, spinMul: 0.4, spinMax: .30, angMax: 35, chaos: .5, turn: 2, rob: .5, robH: 10, delay: .75, listed: 90, accel: .30, fric: 4, vmax: 30, sample: .45, powerMult: .55, wiggle: [.24, .3, 1.4, .3], hardSpin: .6 },
  Putter: { max: 2.5, loft: 3, balloon: 0, sand: .80, grass: .60, spinMul: 1.0, spinMax: 0, angMax: 7, chaos: .065, turn: .45, rob: 0, robH: 1, delay: .1, listed: 30, accel: .20, fric: 4, vmax: 30, sample: .22, powerMult: .2, wiggle: [.045, 0, .75, .2], hardSpin: .4 }
};
const CONTACTS = ['Perfect', 'Good', 'Fat', 'Thin', 'Topped', 'Ground'];
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

/* ------------------------------------------------------------------ course */
class Course {
  constructor(meta, buf) {
    const m = this.meta = meta, O = m.off, u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const sec = k => u8.subarray(O[k][0], O[k][0] + O[k][1]);
    this.ox = m.org[0]; this.oz = m.org[2]; this.cs = m.cs; this.N = 1025;
    const n = 1025 * 1025, hb = sec('h'), H = this.H = new Float64Array(n), raw = new Int32Array(n);
    for (let j = 0, i = 0; j < 1025; j++) for (let k = 0; k < 1025; k++, i++) {
      const z = hb[i] | (hb[n + i] << 8), d = (z >>> 1) ^ -(z & 1);
      raw[i] = d + (k ? raw[i - 1] : (j ? raw[i - 1025] : 0)); H[i] = raw[i] * m.sy;
    }
    this.F = sec('f').slice();
    const nv = m.nv, vb = sec('v'), V = new Float64Array(nv * 3);
    for (let a = 0; a < 3; a++) { let acc = 0; const b = a * nv * 2; for (let i = 0; i < nv; i++) { acc = (acc + (vb[b + i] | (vb[b + nv + i] << 8))) & 65535; V[i * 3 + a] = m.q[a] + acc * m.qs; } }
    const nt = m.nt, ib = sec('i'), ni = nt * 3, T = this.T = new Float64Array(nt * 9); let p = 0;
    for (let i = 0; i < ni; i++) { const z = ib[i] | (ib[ni + i] << 8) | (ib[2 * ni + i] << 16); p += (z >>> 1) ^ -(z & 1); T[i * 3] = V[p * 3]; T[i * 3 + 1] = V[p * 3 + 1]; T[i * 3 + 2] = V[p * 3 + 2]; }
    this.nt = nt; this.tm = sec('m').slice();
    const cb = sec('c').slice(), C = new Float32Array(cb.buffer, 0, m.ncap * 9);
    this.brush = []; this.caps = [];
    for (let i = 0; i < m.ncap; i++) { const c = C.subarray(i * 9, i * 9 + 9), o = { a: [c[2], c[3], c[4]], b: [c[5], c[6], c[7]], r: c[8], mat: c[1], id: i }; (c[0] ? this.brush : this.caps).push(o); }
    this.water = m.water.map(w => ({ c: w[0], u: w[1][0], v: w[1][1], y: w[0][1] })).filter(w => w.u[1] === 0 && w.v[1] === 0 && Math.abs(w.y - 1.77) > .01);
    this.holes = m.holes; this._grid();
  }
  _grid() {
    // CSR grids over x/z for triangles and capsules
    const cell = this.gc = 4, nx = this.gn = 260, ox = this.gx = -420, oz = this.gz = -770;
    const build = (n, bb) => {
      const cnt = new Uint32Array(nx * nx + 1), each = f => { for (let i = 0; i < n; i++) { const b = bb(i); const x0 = Math.max(0, (b[0] - ox) / cell | 0), x1 = Math.min(nx - 1, (b[1] - ox) / cell | 0), z0 = Math.max(0, (b[2] - oz) / cell | 0), z1 = Math.min(nx - 1, (b[3] - oz) / cell | 0); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) f(z * nx + x, i); } };
      each(c => cnt[c + 1]++); for (let i = 0; i < nx * nx; i++) cnt[i + 1] += cnt[i];
      const items = new Uint32Array(cnt[nx * nx]), pos = cnt.slice(); each((c, i) => { items[pos[c]++] = i; }); return { s: cnt, it: items };
    };
    const T = this.T, b = [0, 0, 0, 0];
    this.gt = build(this.nt, i => { const o = i * 9; b[0] = Math.min(T[o], T[o + 3], T[o + 6]) - .1; b[1] = Math.max(T[o], T[o + 3], T[o + 6]) + .1; b[2] = Math.min(T[o + 2], T[o + 5], T[o + 8]) - .1; b[3] = Math.max(T[o + 2], T[o + 5], T[o + 8]) + .1; return b; });
    const cap = L => i => { const c = L[i], r = c.r + .1; b[0] = Math.min(c.a[0], c.b[0]) - r; b[1] = Math.max(c.a[0], c.b[0]) + r; b[2] = Math.min(c.a[2], c.b[2]) - r; b[3] = Math.max(c.a[2], c.b[2]) + r; return b; };
    this.gb = build(this.brush.length, cap(this.brush)); this.gs = build(this.caps.length, cap(this.caps));
    this.stamp = new Uint32Array(this.nt); this.tick = 0;
  }
  // terrain height; same triangle split as Unity's heightmap (diagonal from corner 00 to 11)
  height(x, z) {
    let u = (x - this.ox) / this.cs, v = (z - this.oz) / this.cs;
    u = u < 0 ? 0 : u > 1023.999 ? 1023.999 : u; v = v < 0 ? 0 : v > 1023.999 ? 1023.999 : v;
    const i = u | 0, j = v | 0; u -= i; v -= j; const H = this.H, k = j * 1025 + i;
    const a = H[k], d = H[k + 1026];
    if (u > v) { const b = H[k + 1]; return a + (b - a) * u + (d - b) * v; }
    const c = H[k + 1025]; return a + (d - c) * u + (c - a) * v;
  }
  slope(x, z, e) { e = e || .5; return [(this.height(x + e, z) - this.height(x - e, z)) / (2 * e), (this.height(x, z + e) - this.height(x, z - e)) / (2 * e)]; }
  cellFlag(x, z) { const i = Math.floor((x - this.ox) / 1000 * 1024), j = Math.floor((z - this.oz) / 1000 * 1024); return i < 0 || j < 0 || i > 1023 || j > 1023 ? 0 : this.F[j * 1024 + i]; }
  surf(x, z) { return this.cellFlag(x, z) & 7; }
  tall(x, z) { return (this.cellFlag(x, z) & 8) !== 0; }
  isHole(x, z) { return (this.cellFlag(x, z) & 16) !== 0; }
  // game lie: 0 clean, 1 bunker, 2 tall grass
  lie(x, z) { return this.tall(x, z) ? 2 : this.surf(x, z) === 3 ? 1 : 0; }
  // highest collider surface at or below yMax (terrain or mesh); used for the wind-height ray and for placing the ball
  ground(x, z, yMax) {
    let best = this.isHole(x, z) ? -1e9 : this.height(x, z); if (best > yMax) best = -1e9;
    const c = this._cell(x, z); if (c < 0) return best;
    const T = this.T, g = this.gt;
    for (let q = g.s[c]; q < g.s[c + 1]; q++) {
      const o = g.it[q] * 9, ax = T[o], az = T[o + 2], bx = T[o + 3] - ax, bz = T[o + 5] - az, cx = T[o + 6] - ax, cz = T[o + 8] - az, D = bx * cz - cx * bz;
      if (D > -1e-9) continue;            // walls, or faces that look down
      const px = x - ax, pz = z - az, s = (px * cz - cx * pz) / D, t = (bx * pz - px * bz) / D;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const y = T[o + 1] + s * (T[o + 4] - T[o + 1]) + t * (T[o + 7] - T[o + 1]); if (y > best && y <= yMax) best = y;
    }
    return best;
  }
  _cell(x, z) { const i = Math.floor((x - this.gx) / this.gc), j = Math.floor((z - this.gz) / this.gc); return i < 0 || j < 0 || i >= this.gn || j >= this.gn ? -1 : j * this.gn + i; }
  waterAt(x, z) { let y = -1e9; for (const w of this.water) { if (inPlane(w, x, z) && w.y > y) y = w.y; } return y; }
  // triangles whose bounds touch the box; terrain triangles are produced on the fly
  gather(x0, x1, y0, y1, z0, z1, out) {
    out.length = 0; const cs = this.cs, H = this.H;
    let i0 = Math.max(0, Math.floor((x0 - this.ox) / cs)), i1 = Math.min(1023, Math.floor((x1 - this.ox) / cs)), j0 = Math.max(0, Math.floor((z0 - this.oz) / cs)), j1 = Math.min(1023, Math.floor((z1 - this.oz) / cs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (this.F[j * 1024 + i] & 16) continue;
      const k = j * 1025 + i, a = H[k], b = H[k + 1], c = H[k + 1025], d = H[k + 1026];
      if (Math.max(a, b, c, d) < y0 || Math.min(a, b, c, d) > y1) continue;
      const X = this.ox + i * cs, Z = this.oz + j * cs;
      out.push(-1, X, a, Z, X + cs, d, Z + cs, X + cs, b, Z, -1, X, a, Z, X, c, Z + cs, X + cs, d, Z + cs);
    }
    const g = this.gt, T = this.T, st = this.stamp, tk = ++this.tick, n = this.gn;
    i0 = Math.max(0, Math.floor((x0 - this.gx) / this.gc)); i1 = Math.min(n - 1, Math.floor((x1 - this.gx) / this.gc)); j0 = Math.max(0, Math.floor((z0 - this.gz) / this.gc)); j1 = Math.min(n - 1, Math.floor((z1 - this.gz) / this.gc));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let q = g.s[j * n + i], e = g.s[j * n + i + 1]; q < e; q++) {
      const t = g.it[q]; if (st[t] === tk) continue; st[t] = tk; const o = t * 9;
      if (Math.max(T[o + 1], T[o + 4], T[o + 7]) < y0 || Math.min(T[o + 1], T[o + 4], T[o + 7]) > y1) continue;
      if (Math.max(T[o], T[o + 3], T[o + 6]) < x0 || Math.min(T[o], T[o + 3], T[o + 6]) > x1 || Math.max(T[o + 2], T[o + 5], T[o + 8]) < z0 || Math.min(T[o + 2], T[o + 5], T[o + 8]) > z1) continue;
      out.push(this.tm[t], T[o], T[o + 1], T[o + 2], T[o + 3], T[o + 4], T[o + 5], T[o + 6], T[o + 7], T[o + 8]);
    }
    return out;
  }
  near(grid, list, x, z) { const c = this._cell(x, z), r = []; if (c >= 0) for (let q = grid.s[c]; q < grid.s[c + 1]; q++) r.push(list[grid.it[q]]); return r; }
}
function inPlane(w, x, z) { const dx = x - w.c[0], dz = z - w.c[2], lu = w.u[0] * w.u[0] + w.u[2] * w.u[2], lv = w.v[0] * w.v[0] + w.v[2] * w.v[2]; return Math.abs(dx * w.u[0] + dz * w.u[2]) <= lu && Math.abs(dx * w.v[0] + dz * w.v[2]) <= lv; }

// closest point on triangle (Ericson); returns region 0 = face, 1 = edge/vertex
const CP = [0, 0, 0, 0];
function closest(px, py, pz, B, o) {
  const ax = B[o], ay = B[o + 1], az = B[o + 2], abx = B[o + 3] - ax, aby = B[o + 4] - ay, abz = B[o + 5] - az, acx = B[o + 6] - ax, acy = B[o + 7] - ay, acz = B[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const set = (s, t, r) => { CP[0] = ax + s * abx + t * acx; CP[1] = ay + s * aby + t * acy; CP[2] = az + s * abz + t * acz; CP[3] = r; };
  if (d1 <= 0 && d2 <= 0) return set(0, 0, 1);
  const bpx = px - B[o + 3], bpy = py - B[o + 4], bpz = pz - B[o + 5], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(1, 0, 1);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0, 1);
  const cpx = px - B[o + 6], cpy = py - B[o + 7], cpz = pz - B[o + 8], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(0, 1, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6), 1);
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return set(1 - w, w, 1); }
  const k = 1 / (va + vb + vc); set(vb * k, vc * k, 0);
}
function onTri(p, B, o) { closest(p[0], p[1], p[2], B, o); return Math.hypot(p[0] - CP[0], p[1] - CP[1], p[2] - CP[2]) < 1e-3; }
function closestSeg(px, py, pz, c) {
  const a = c.a, b = c.b, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz; let t = L > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / L : 0; t = clamp01(t);
  CP[0] = a[0] + dx * t; CP[1] = a[1] + dy * t; CP[2] = a[2] + dz * t;
}
// signed plane distance of a point to a triangle (front side positive)
function planeDist(px, py, pz, B, o) {
  const ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, cx = B[o + 6] - ax, cy = B[o + 7] - ay, cz = B[o + 8] - az;
  const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; return (px - ax) * nx + (py - ay) * ny + (pz - az) * nz;
}
function triNormal(B, o) {
  const ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, cx = B[o + 6] - ax, cy = B[o + 7] - ay, cz = B[o + 8] - az;
  const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx, l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l];
}
// how far a motion m goes into the front of a triangle (PhysX only sweeps triangles where this is >= 0.75 r)
function closing(mx, my, mz, B, o) {
  const ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, cx = B[o + 6] - ax, cy = B[o + 7] - ay, cz = B[o + 8] - az;
  const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; return -(mx * nx + my * ny + mz * nz) / Math.hypot(nx, ny, nz);
}

/* ------------------------------------------------------------------ launch */
function nerf(angle, spin) { if ((angle > 0 && spin < 0) || (angle < 0 && spin > 0)) return 1; const f = Math.abs(angle + spin * 80); return 1 - clamp01((f - 30) / 30) * .15; }
/* shot: {club, power (0..max), aim (deg, compass style: 0 = +z, clockwise), angle (face, + = left), spin (+ = draw/left),
 *        loft (deg), contact, lie (0/1/2), stance (-1..1, + = golfer forward), wind {x,z} in game units, launchMul} */
function launch(shot) {
  const c = CLUBS[shot.club]; let P = shot.power; const contact = shot.contact;
  if (contact === 'Ground') P *= .3;
  P *= 300; if (shot.lie === 1) P *= c.sand; if (shot.lie === 2) P *= c.grass;
  const L = shot.loft / 90, a = (shot.angle - shot.aim) * Math.PI / 180;
  let x = -Math.sin(a) * P * (1 - L), y = P * L, z = Math.cos(a) * P * (1 - L);
  if (contact === 'Topped') { y *= .4 * .65; x *= .65; z *= .65; }
  else if (contact === 'Thin') { y *= .6 * .81; x *= .81; z *= .81; }
  else if (contact === 'Fat') { y *= .9 * .9; x *= .6 * .9; z *= .6 * .9; }
  else if (contact === 'Ground') { x *= .15; y *= .15; z *= .15; }
  const n = nerf(shot.angle, shot.spin) * DT, s = contact === 'Ground' ? 0 : 400 * .8 * shot.spin * DT, yaw = shot.aim * Math.PI / 180;
  // Vector3.left rotated by the golfer's yaw
  return { v: [x * n, y * n, z * n], side: [-Math.cos(yaw) * s, 0, Math.sin(yaw) * s] };
}

/* ------------------------------------------------------------------ flight + ground */
function simulate(course, shot, opt) {
  opt = opt || {}; const rng = opt.rng || null, fps = opt.fps || 120, maxT = opt.maxT || 70, raw = !!opt.raw, rec = opt.rec !== false;
  const club = CLUBS[shot.club], L = launch(shot), thr = shot.club === 'Putter' ? .4 : 2;
  let [x, y, z] = shot.pos, [vx, vy, vz] = L.v, [sx, , sz] = L.side, wx = 0, wy = 0, wz = 0, fx = 0, fy = 0, fz = 0;
  const balloonOn = shot.contact !== 'Ground' && shot.contact !== 'Topped', bPow = clamp01(((shot.contact === 'Ground' ? .3 : 1) * shot.power / club.max - .2) * 2), bK = balloonOn ? club.balloon * (1 - clamp01(shot.stance || 0)) * bPow : 0;
  const W = shot.wind || { x: 0, z: 0 }, windK = .1;
  const path = rec ? [x, y, z] : null, events = []; const x0 = x, y0 = y, z0 = z;
  let t = 0, inContact = false, last = '', touched = '', bounced = false, spinDone = false, hi = 0, apex = y, carry = null, terrMat = SURF_MAT[course.surf(x, z)];
  let braking = 0, speedT = 0, contactT = 0, fricStart = club.delay + .1, end = null, frame = 0, fixed = 0, still = 0;
  const tri = [], C = [], inBrush = new Set(), hole = opt.hole || null, allHoles = course.holes, cups = allHoles.filter(h => Math.hypot(h.p[0] - x, h.p[2] - z) < 420);
  for (const b of course.near(course.gb, course.brush, x, z)) { closestSeg(x, y, z, b); if (Math.hypot(x - CP[0], y - CP[1], z - CP[2]) < b.r + R) inBrush.add(b.id); }
  let ground0 = course.ground(x, z, y + 1);
  const step = () => {
    inContact = false; t += DT;
    const gy = course.ground(x, z, y + 1), h = gy > -1e8 ? y - gy : 0;
    let ax = 0, ay = -G, az = 0;
    if (bK) ay += bK / t;
    const k = clamp01((h - 1) / 10) * windK; ax += W.x * k + sx; az += W.z * k + sz;
    terrMat = SURF_MAT[course.surf(x, z)];
    ax += fx; ay += fy; az += fz; fx = fy = fz = 0;
    const px = x, py = y, pz = z;
    vx += ax * DT; vy += ay * DT; vz += az * DT; const ld = 1 - LIN_DAMP * DT; vx *= ld; vy *= ld; vz *= ld;
    const ad = 1 - ANG_DAMP * DT; wx *= ad; wy *= ad; wz *= ad; const wm = Math.hypot(wx, wy, wz); if (wm > MAX_W) { const q = MAX_W / wm; wx *= q; wy *= q; wz *= q; }
    // ---- discrete contacts, found at the start-of-step pose
    C.length = 0; const m = R + CONTACT; course.gather(x - m, x + m, y - m, y + m, z - m, z + m, tri);
    for (let o = 0; o < tri.length; o += 10) {
      if (planeDist(x, y, z, tri, o + 1) <= 0) continue; closest(x, y, z, tri, o + 1);
      const dx = x - CP[0], dy = y - CP[1], dz = z - CP[2], d = Math.hypot(dx, dy, dz); if (d >= m || d < 1e-9) continue;
      C.push({ n: [dx / d, dy / d, dz / d], s: d - R, mat: tri[o] < 0 ? terrMat : course.meta.mats[tri[o]], e: CP[3], o: o + 1, p: [CP[0], CP[1], CP[2]], N: 0, T: [0, 0, 0] });
    }
    const sol = course.near(course.gs, course.caps, x, z);
    for (const c of sol) { closestSeg(x, y, z, c); const dx = x - CP[0], dy = y - CP[1], dz = z - CP[2], d = Math.hypot(dx, dy, dz); if (d < c.r + m && d > 1e-9) C.push({ n: [dx / d, dy / d, dz / d], s: d - c.r - R, mat: course.meta.mats[c.mat], e: 0, o: -1, p: [0, 1e9, 0], N: 0, T: [0, 0, 0] }); }
    // an edge point is a real contact only if no triangle through that point is closer to the ball (internal edges)
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (!c.e) continue; const lim = c.s + R - 1e-6; for (let o = 0; o < tri.length; o += 10) { if (o + 1 === c.o || !onTri(c.p, tri, o + 1) || planeDist(x, y, z, tri, o + 1) <= 0) continue; closest(x, y, z, tri, o + 1); if (Math.hypot(x - CP[0], y - CP[1], z - CP[2]) < lim) { C.splice(i--, 1); break; } } }
    if (C.length > 1) { // drop edge hits that belong to a touching face, and duplicates
      C.sort((a, b) => a.e - b.e || a.s - b.s);
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const a = C[i], b = C[j]; if (a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] > .9995 || (b.e && !a.e && a.o > 0 && onTri(b.p, tri, a.o)) || (b.e && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < 1e-3)) { C.splice(j--, 1); } }
      if (C.length > 6) C.length = 6;
    }
    let hitImp = 0;
    if (C.length) {
      for (const c of C) { const mt = MAT[c.mat]; c.mu = mt[0]; const vn = vx * c.n[0] + vy * c.n[1] + vz * c.n[2]; c.tgt = (-vn > thr && -vn > c.s / DT) ? -mt[1] * vn : -1e9; c.b = c.s > 0 ? -c.s / DT : Math.min(-c.s * .8 / DT, MAX_DEPEN); }
      const pass = (bias, it) => {
        for (let q = 0; q < it; q++) {
          for (const c of C) { const n = c.n, vn = vx * n[0] + vy * n[1] + vz * n[2]; let want = c.tgt > -1e8 ? c.tgt : (c.s > 0 ? c.b : (bias ? c.b : 0)); let d = want - vn, N = Math.max(0, c.N + d); d = N - c.N; c.N = N; vx += n[0] * d; vy += n[1] * d; vz += n[2] * d; }
          for (const c of C) {
            const n = c.n; // slip at the contact point: v + w x (-R n)
            let ux = vx - R * (wy * n[2] - wz * n[1]), uy = vy - R * (wz * n[0] - wx * n[2]), uz = vz - R * (wx * n[1] - wy * n[0]); const un = ux * n[0] + uy * n[1] + uz * n[2]; ux -= un * n[0]; uy -= un * n[1]; uz -= un * n[2];
            let tx = c.T[0] - ux / 3.5, ty = c.T[1] - uy / 3.5, tz = c.T[2] - uz / 3.5; const tm = Math.hypot(tx, ty, tz), lim = c.mu * c.N; if (tm > lim) { const f = tm > 0 ? lim / tm : 0; tx *= f; ty *= f; tz *= f; }
            const dx = tx - c.T[0], dy = ty - c.T[1], dz = tz - c.T[2]; c.T[0] = tx; c.T[1] = ty; c.T[2] = tz; vx += dx; vy += dy; vz += dz;
            const f = 2.5 / R; // torque arm / inertia: r x J with r = -R n, I = 0.4 R^2
            wx -= f * (n[1] * dz - n[2] * dy); wy -= f * (n[2] * dx - n[0] * dz); wz -= f * (n[0] * dy - n[1] * dx);
          }
        }
      };
      pass(true, 10); const bx = vx, by = vy, bz = vz; pass(false, 3); x += bx * DT; y += by * DT; z += bz * DT;
      for (const c of C) hitImp = Math.max(hitImp, c.N);
      inContact = true; const c0 = C[0]; if (t > .1) { last = c0.mat; }
      touch(c0.mat, hitImp);
    } else { x += vx * DT; y += vy * DT; z += vz * DT; }
    // ---- continuous sweep
    const mx = x - px, my = y - py, mz = z - pz, mm = Math.hypot(mx, my, mz);
    if (mm > .0375) {
      const e = R + .02; course.gather(Math.min(x, px) - e, Math.max(x, px) + e, Math.min(y, py) - e, Math.max(y, py) + e, Math.min(z, pz) - e, Math.max(z, pz) + e, tri);
      const cl = mm < 3 ? sol.concat(course.near(course.gs, course.caps, x, z).filter(c => !sol.includes(c))) : sol;
      if (tri.length || cl.length) {
        for (let o = 0; o < tri.length; o += 10) if (planeDist(px, py, pz, tri, o + 1) <= 0 || closing(mx, my, mz, tri, o + 1) < .0375) tri[o] = -9;
        let s = 0, hit = null; const ux = mx / mm, uy = my / mm, uz = mz / mm;
        for (let it = 0; it < 48; it++) {
          const qx = px + ux * s, qy = py + uy * s, qz = pz + uz * s; let best = 1e9, bn = null, bm = null;
          for (let o = 0; o < tri.length; o += 10) {
            const B = tri; if (B[o] === -9) continue; closest(qx, qy, qz, B, o + 1); const dx = qx - CP[0], dy = qy - CP[1], dz = qz - CP[2], d = Math.hypot(dx, dy, dz), g = d - R;
            if (g < best && (dx * ux + dy * uy + dz * uz) < 0) { best = g; bn = triNormal(B, o + 1); bm = B[o] < 0 ? terrMat : course.meta.mats[B[o]]; }
          }
          for (const c of cl) { closestSeg(qx, qy, qz, c); const dx = qx - CP[0], dy = qy - CP[1], dz = qz - CP[2], d = Math.hypot(dx, dy, dz), g = d - R - c.r; if (g < best && (dx * ux + dy * uy + dz * uz) < 0) { best = g; bn = [dx / d, dy / d, dz / d]; bm = course.meta.mats[c.mat]; } }
          if (!bn) break; if (best < 2e-4) { hit = [bn, bm]; break; }
          s += Math.max(best, 1e-4); if (s > mm) break;
        }
        if (hit) {
          const n = hit[0], vn = vx * n[0] + vy * n[1] + vz * n[2];
          x = px + ux * s; y = py + uy * s; z = pz + uz * s;
          if (vn < 0) { const j = -(1 + MAT[hit[1]][1]) * vn; vx += j * n[0]; vy += j * n[1]; vz += j * n[2]; touch(hit[1], j); if (t > .1 && !last) last = hit[1]; }
        }
      }
    }
    if (!isFinite(x + y + z)) { end = 'lost'; return; }
    // ---- triggers
    const br = course.near(course.gb, course.brush, x, z);
    for (const b of br) {
      closestSeg(x, y, z, b); const inside = Math.hypot(x - CP[0], y - CP[1], z - CP[2]) < b.r + R;
      if (inside && !inBrush.has(b.id)) { inBrush.add(b.id); vx *= .5; vy *= .5; vz *= .5; bounced = true; const s = Math.hypot(vx, vy, vz) * 40; if (rng) { fx += (rng() - .5) * s; fy += (rng() - .5) * s; fz += (rng() - .5) * s; } events.push({ k: 'tree', t, p: [x, y, z], tree: b.id }); }
      else if (!inside) inBrush.delete(b.id);
    }
    for (const w of course.water) if (y <= w.y + .155 && py > w.y - .155 && inPlane(w, x, z)) {
      const hs = Math.abs(vx) + Math.abs(vz), sp = Math.hypot(vx, vy, vz);
      if (sp > 17.5 && Math.abs(vy) / hs < .1) { if (vy < 0) { vy = -vy; y = Math.max(y, w.y + .156); events.push({ k: 'skim', t, p: [x, y, z] }); } }
      else { y = w.y; end = 'water'; if (!carry) carry = [x, y, z, t]; events.push({ k: 'water', t, p: [x, y, z] }); }
    }
    for (const h of cups) {
      const dx = x - h.p[0], dy = y - h.p[1], dz = z - h.p[2]; if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue;
      if (dx * dx + dy * dy + dz * dz < .22 * .22) { vx *= .94; vy *= .94; vz *= .94; vy -= .1; }
      if (Math.abs(dx) < .74 && Math.abs(dz) < .74 && dy < -.115 && dy > -1.25) { end = 'holed'; if (!carry) carry = [x, y, z, t]; events.push({ k: 'holed', t, p: [x, y, z], hole: h.n }); }
    }
    if (y > apex) apex = y; if (y < -40) end = 'lost';
    if (rec) path.push(x, y, z);
  };
  const touch = (mat, imp) => { if (t > .1) { if (!bounced || imp > .3) events.push({ k: 'bounce', t, p: [x, y, z], mat, imp }); bounced = true; touched = mat; if (!carry && t > .1) carry = [x, y, z, t]; } };
  const frameStep = d => {
    if (raw) return; // physics-only mode for the PhysX comparison
    // SpinApplication coroutine
    if (!spinDone) {
      if (!bounced) hi = Math.max(hi, y);
      else { spinDone = true; const q = clamp01((hi - y) / club.robH) * (touched === 'Green' ? 1 : 0), f = 1 - clamp01(q * club.rob); vx *= f; vz *= f; sx = sz = 0; }
    }
    // BonusFriction coroutine
    if (t < fricStart || !last) return;
    let flag = false;
    if (inContact) { contactT += d; if (contactT > ((last === 'OuterRough' || last === 'Dirt') ? 2 : 30)) flag = true; } else contactT = 0;
    const sp = Math.hypot(vx, vy, vz); speedT = sp < .5 ? speedT + d : 0; if (speedT > .5) flag = true;
    if (!flag) { braking = 0; return; }
    braking = last === 'PuttPutt' ? 0 : braking + d * (last === 'OuterRough' || last === 'Dirt' || last === 'Bunker' ? .3 : .1);
    const k = 1 - Math.min(1, braking); vx *= k; vz *= k;
    if (Math.hypot(vx, vz) < .02 && inContact) end = 'rest';
  };
  const fd = 1 / fps; let clock = 0;
  while (!end && clock < maxT) { clock += fd; while (fixed + DT <= clock + 1e-9 && !end) { fixed += DT; step(); } if (!end) frameStep(fd); }
  if (!end) end = 'rest';
  const total = Math.hypot(x - x0, z - z0);
  return { path, events, end, pos: [x, y, z], t, apex: apex - y0, carry: carry ? Math.hypot(carry[0] - x0, carry[2] - z0) : total, carryPos: carry, total, v0: L.v, side: L.side, surf: course.surf(x, z), lie: course.lie(x, z), holed: end === 'holed' };
}

/* the same flight over a flat, empty plane: used for the wind comparison and the distance tables */
function flatFlight(shot) {
  const c = CLUBS[shot.club], L = launch(shot), on = shot.contact !== 'Ground' && shot.contact !== 'Topped', bK = on ? c.balloon * (1 - clamp01(shot.stance || 0)) * clamp01((shot.power / c.max - .2) * 2) : 0;
  let x = 0, y = 0, z = 0, [vx, vy, vz] = L.v, t = 0, ap = 0; const p = [[0, 0, 0]], W = shot.wind || { x: 0, z: 0 }, d = 1 - LIN_DAMP * DT;
  while (t < 60) { t += DT; const k = clamp01((y - 1) / 10) * .1; vx = (vx + (W.x * k + L.side[0]) * DT) * d; vy = (vy + (bK / t - G) * DT) * d; vz = (vz + (W.z * k + L.side[2]) * DT) * d; const oy = y; x += vx * DT; y += vy * DT; z += vz * DT; if (y > ap) ap = y; if (y <= 0) { const f = oy > 0 ? oy / (oy - y) : 1; x -= vx * DT * (1 - f); z -= vz * DT * (1 - f); p.push([x, 0, z]); break; } p.push([x, y, z]); }
  return { carry: z, side: x, apex: ap, t, path: p };
}

/* place the ball: resting height on whatever is there */
function place(course, x, z, yMax) { const g = course.ground(x, z, yMax === undefined ? 1e9 : yMax); return [x, (g > -1e8 ? g : course.height(x, z)) + R, z]; }

/* power whose simulated result best matches a wanted distance along the aim (or leaves the ball nearest the target point) */
function solvePower(course, shot, target, opt) {
  const c = CLUBS[shot.club]; let best = null; const N = opt && opt.n || 24, tx = target[0], tz = target[2];
  const run = p => { const r = simulate(course, Object.assign({}, shot, { power: p }), { rec: false, fps: opt && opt.fps }); const miss = r.holed ? 0 : Math.hypot(r.pos[0] - tx, r.pos[2] - tz) + (r.end === 'water' || r.end === 'lost' ? 1000 : 0); const o = { power: p, miss, r }; if (!best || miss < best.miss) best = o; return o; };
  for (let i = 1; i <= N; i++) run(c.max * i / N);
  let w = c.max / N; for (let k = 0; k < 4; k++) { const b = best.power; w /= 2.5; for (const s of [-2, -1, 1, 2]) { const p = b + s * w; if (p > 0 && p <= c.max) run(p); } }
  return best;
}

/* ------------------------------------------------------------------ drift (Spin.cs) */
class Drift {
  constructor(clubName, difficulty, rng) { this.c = CLUBS[clubName]; this.d = difficulty; this.r = rng || Math.random; this.a = 0; this.p = 0; this.va = 0; this.vp = 0; this.fa = this._new(); this.fp = this._new(); }
  _new() { return { on: false, left: .3 + this.r() * .3, f: 0 }; }
  _tick(o, dt) { o.left -= dt; if (o.left <= 0) { if (o.on) { o.on = false; o.f = 0; o.left = .3 + this.r() * .3; } else { o.on = true; o.f = (.3 + this.r() * .3) * (this.r() < .5 ? -1 : 1); o.left = .4 + this.r(); } } return o.f; }
  step(dt, keyA, keyP) {
    const c = this.c, on = this.d > 0; const fa = on ? this._tick(this.fa, dt) : 0, fp = on ? this._tick(this.fp, dt) : 0;
    this.va += fa * c.chaos * dt + (keyA || 0) * c.turn * .9 * dt; this.vp += fp * dt + (keyP || 0) * c.turn * dt;
    const k = Math.min(1, 5 * dt); this.va *= 1 - k; this.vp *= 1 - k;
    this.a += this.va * dt * 100; this.p += this.vp * dt; this.a = Math.max(-c.angMax, Math.min(c.angMax, this.a)); this.p = Math.max(-c.spinMax, Math.min(c.spinMax, this.p));
    if (c.spinMax === 0) this.vp = 0;
  }
  // m_spin: + draws left. Normal mode reads the path offset; Hard mode couples it to face minus path.
  get spin() {
    const c = this.c; if (this.d !== 2) return -this.p * c.spinMul;
    const s = (this.a - Math.atan2(this.p, 1.079) * 180 / Math.PI) * .025 * c.hardSpin; return Math.max(-.35, Math.min(.35, s));
  }
}
function shotName(clubName, angle, spin, hard) {
  const w = CLUBS[clubName].wiggle, n = angle / 35, s = spin / .4, k = n + s * w[2]; let a = w[0], b = w[1], c = w[3]; if (hard) { a *= 1.3; b *= .3; c *= .8; }
  if (Math.abs(k) < a) { if (Math.abs(n) < b) return 'Straight'; if (s > c) return 'Draw'; if (s < -c) return 'Fade'; return 'Straight'; } return k < 0 ? 'Slice' : 'Hook';
}
const api = { Course, CLUBS, MAT, SURF, SURF_MAT, CONTACTS, launch, simulate, place, flatFlight, solvePower, nerf, Drift, shotName, DT, G, R, LIN_DAMP };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
