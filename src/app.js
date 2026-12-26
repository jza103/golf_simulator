/* Page logic: map, controls, caddie, round tracking. Physics lives in sim.js. */
(function () {
'use strict';
const S = window.Sim, $ = id => document.getElementById(id), D2R = Math.PI / 180;
const TYP_LOFT = { Driver: 18, Hybrid: 21.5, Iron: 34.5, Wedge: 46.5, Putter: 0 }; // typical launch angle the game reads at impact, centred stance
const TYP_PATH = { Driver: -4.6, Hybrid: -4.3, Iron: -4, Wedge: -3.4, Putter: -2.1 }; // typical club path, degrees above level; about 15 lower with the golfer fully forward
/* the game's Backspin readout: 6.75 * (launch - path / 2) * power. Thin and Topped show 0, a ground hit shows nothing */
const backspin = () => st.contact === 'Ground' ? null : /Thin|Topped/.test(st.contact) ? 0 : Math.round(.675 * (st.loft - (TYP_PATH[st.club] - 15 * st.stance) / 2) * S.CLUBS[st.club].max * st.pow / 100) * 10;
const LOFT_PER_STANCE = 16; // degrees lost with the golfer fully forward
const LIES = ['Clean lie', 'Bunker', 'Tall grass'];
let C, base, holes;
let grab = null; // what the pointer holds on the map
const st = { hole: 0, mode: 'practice', club: 'Driver', contact: 'Good', pow: 80, aim: 0, loft: TYP_LOFT.Driver, loftAuto: true, stance: 0, angle: 0, spin: 0, mph: 0, windTo: 0, lie: 'auto', pos: [0, 0, 0], rand: true, drift: false, wait: 1.0, spread: false, round: null, diff: 1, live: true, gust: false };
const view = { x: 0, z: 0, s: 3, rot: 0 };
let pred = null, anim = null, spreadPts = null, lastShot = null, dirty = true, needPred = true;

const cv = $('map'), ctx = cv.getContext('2d'), pf = $('profile'), pctx = pf.getContext('2d');
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const fmt = (v, d) => (Math.abs(v) < .05 && !d ? 0 : v).toFixed(d === undefined ? 0 : d);
const norm = a => { a %= 360; return a > 180 ? a - 360 : a <= -180 ? a + 360 : a; };
const onSurf = n => ['in outer rough', 'on the fairway', 'on the green', 'in a bunker', 'in the rough', 'on dirt', 'on a tee'][n];
const curLie = () => st.lie === 'auto' ? C.lie(st.pos[0], st.pos[2]) : +st.lie;
const pin = () => holes[st.hole].p;
const windVec = () => ({ x: Math.sin(st.windTo * D2R) * st.mph / 2.5, z: Math.cos(st.windTo * D2R) * st.mph / 2.5 });
function shotNow(over) {
  return Object.assign({ club: st.club, power: S.CLUBS[st.club].max * st.pow / 100, aim: st.aim, angle: st.angle, spin: st.spin / 10, loft: st.loft, contact: st.contact, lie: curLie(), stance: st.stance, wind: windVec(), pos: st.pos.slice() }, over || {});
}

/* ---------------------------------------------------------------- course load + base picture */
async function inflate(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
const SURF_RGB = [[74, 98, 58], [122, 168, 84], [150, 205, 120], [226, 205, 150], [96, 128, 66], [148, 118, 84], [136, 186, 104]];
const MAT_RGB = { Concrete: [146, 138, 128], Metal: [150, 160, 168], Wood: [160, 118, 78], Plastic: [176, 176, 182], PuttPutt: [88, 178, 150], 'Tree Trunk': [120, 92, 66], Green: SURF_RGB[2], Default: [168, 160, 152], BulletProofGlass: [170, 200, 210] };
function bake() {
  const N = 2048, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), d = im.data, top = new Float32Array(N * N), u = 1000 / N, lx = -.5, ly = .75, lz = .43;
  const put = (o, rgb, sh) => { d[o] = rgb[0] * sh; d[o + 1] = rgb[1] * sh; d[o + 2] = rgb[2] * sh; d[o + 3] = 255; };
  for (let r = 0, i = 0; r < N; r++) { const z = C.oz + 1000 - (r + .5) * u; for (let q = 0; q < N; q++, i++) {
    const x = C.ox + (q + .5) * u, h = C.height(x, z), gx = (C.height(x + .6, z) - h) / .6, gz = (C.height(x, z + .6) - h) / .6, L = Math.hypot(gx, 1, gz), sh = Math.max(.35, Math.min(1.35, .28 + .95 * (-gx * lx + ly - gz * lz) / L));
    top[i] = h; const f = C.cellFlag(x, z); let col = SURF_RGB[f & 7], k = sh; if (f & 8) { k *= ((q * 7 + r * 13) % 11 < 4) ? .7 : .84; } put(i * 4, col, k);
  } }
  for (const w of C.water) { const ex = Math.abs(w.u[0]) + Math.abs(w.v[0]), ez = Math.abs(w.u[2]) + Math.abs(w.v[2]), q0 = Math.max(0, Math.floor((w.c[0] - ex - C.ox) / u)), q1 = Math.min(N - 1, Math.ceil((w.c[0] + ex - C.ox) / u)), r0 = Math.max(0, Math.floor((C.oz + 1000 - w.c[2] - ez) / u)), r1 = Math.min(N - 1, Math.ceil((C.oz + 1000 - w.c[2] + ez) / u));
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) { const x = C.ox + (q + .5) * u, z = C.oz + 1000 - (r + .5) * u, i = r * N + q; if (top[i] >= w.y) continue; const dx = x - w.c[0], dz = z - w.c[2]; if (Math.abs(dx * w.u[0] + dz * w.u[2]) > w.u[0] ** 2 + w.u[2] ** 2 || Math.abs(dx * w.v[0] + dz * w.v[2]) > w.v[0] ** 2 + w.v[2] ** 2) continue; const dep = Math.min(1, (w.y - top[i]) / 4); top[i] = w.y; put(i * 4, [92 - 40 * dep, 156 - 46 * dep, 190 - 30 * dep], 1); } }
  const T = C.T;
  for (let t = 0; t < C.nt; t++) { const o = t * 9, bx = T[o + 3] - T[o], by = T[o + 4] - T[o + 1], bz = T[o + 5] - T[o + 2], cx = T[o + 6] - T[o], cy = T[o + 7] - T[o + 1], cz = T[o + 8] - T[o + 2], ny = bz * cx - bx * cz; if (ny <= 1e-7) continue;
    const nx = by * cz - bz * cy, nz = bx * cy - by * cx, L = Math.hypot(nx, ny, nz), sh = Math.max(.4, Math.min(1.3, .3 + .95 * (nx * lx + ny * ly + nz * lz) / L)), rgb = MAT_RGB[C.meta.mats[C.tm[t]]] || MAT_RGB.Default;
    const X = [T[o], T[o + 3], T[o + 6]], Z = [T[o + 2], T[o + 5], T[o + 8]], q0 = Math.max(0, Math.floor((Math.min(...X) - C.ox) / u)), q1 = Math.min(N - 1, Math.floor((Math.max(...X) - C.ox) / u)), r0 = Math.max(0, Math.floor((C.oz + 1000 - Math.max(...Z)) / u)), r1 = Math.min(N - 1, Math.floor((C.oz + 1000 - Math.min(...Z)) / u)), Dn = -ny;
    for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) { const px = C.ox + (q + .5) * u - T[o], pz = C.oz + 1000 - (r + .5) * u - T[o + 2], a = (px * cz - cx * pz) / Dn, b = (bx * pz - px * bz) / Dn; if (a < 0 || b < 0 || a + b > 1) continue; const y = T[o + 1] + a * by + b * cy, i = r * N + q; if (y > top[i]) { top[i] = y; put(i * 4, rgb, sh); } }
  }
  g.putImageData(im, 0, 0); return c;
}

/* ---------------------------------------------------------------- view */
function fit() { const h = holes[st.hole], a = st.mode === 'round' || h.par ? [st.pos[0], st.pos[2]] : [h.p[0] - 40, h.p[2]], b = [h.p[0], h.p[2]], W = cv.clientWidth, H = cv.clientHeight; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.max(14, Math.hypot(dx, dz)); view.x = (a[0] + b[0]) / 2; view.z = (a[1] + b[1]) / 2; view.rot = Math.hypot(dx, dz) > .5 ? Math.atan2(dx, dz) : 0; view.s = Math.min((H - Math.min(130, H * .4)) / L, W / Math.max(30, L * .5)); dirty = true; }
const toScr = (x, z) => { const X = (x - view.x) * view.s, Y = -(z - view.z) * view.s, c = Math.cos(-view.rot), s = Math.sin(-view.rot); return [cv.clientWidth / 2 + X * c - Y * s, cv.clientHeight / 2 + 0 + X * s + Y * c]; };
const toWorld = (sx, sy) => { const a = sx - cv.clientWidth / 2, b = sy - cv.clientHeight / 2, c = Math.cos(view.rot), s = Math.sin(view.rot), X = a * c - b * s, Y = a * s + b * c; return [view.x + X / view.s, view.z - Y / view.s]; };

function draw() {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#39482f'; ctx.fillRect(0, 0, W, H);
  const world = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(W / 2, H / 2); ctx.rotate(-view.rot); ctx.scale(view.s, view.s); ctx.translate(-view.x, view.z); };
  world(); ctx.imageSmoothingEnabled = true; ctx.drawImage(base, C.ox, -(C.oz + 1000), 1000, 1000);
  const R = Math.hypot(W, H) / 2 / view.s + 6, vis = (x, z, r) => Math.hypot(x - view.x, z - view.z) < R + r, px = 1 / view.s;
  if ($('oSlope').checked) contours(R, px);
  if ($('oTrees').checked) {
    for (const b of C.brush) if (vis(b.a[0], b.a[2], b.r)) { ctx.beginPath(); ctx.arc(b.a[0], -b.a[2], b.r, 0, 7); ctx.fillStyle = 'rgba(28,62,34,.62)'; ctx.fill(); ctx.lineWidth = 1.2 * px; ctx.strokeStyle = 'rgba(12,34,18,.75)'; ctx.stroke(); }
    for (const b of C.caps) if (vis(b.a[0], b.a[2], b.r)) { ctx.beginPath(); ctx.arc(b.a[0], -b.a[2], Math.max(b.r, 1.2 * px), 0, 7); ctx.fillStyle = '#5b3f28'; ctx.fill(); }
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const h of holes) { const p = toScr(h.p[0], h.p[2]); if (p[0] < -30 || p[1] < -30 || p[0] > W + 30 || p[1] > H + 30) continue; const on = h === holes[st.hole];
    ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, .19 * view.s), 0, 7); ctx.fillStyle = '#111'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 30); ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(p[0], p[1] - 30); ctx.lineTo(p[0] + 22, p[1] - 23); ctx.lineTo(p[0], p[1] - 14); ctx.closePath(); ctx.fillStyle = on ? '#d5372f' : '#6d6d6d'; ctx.fill(); if (typeof h.n === 'number') { ctx.fillStyle = '#fff'; ctx.font = '700 10px system-ui'; ctx.fillText(h.n, p[0] + 3, p[1] - 19); } }
  // aim line
  const b0 = toScr(st.pos[0], st.pos[2]), Lr = Math.max(20, pred ? pred.total * 1.1 : 60), ar = st.aim * D2R, a1 = toScr(st.pos[0] + Math.sin(ar) * Lr, st.pos[2] + Math.cos(ar) * Lr);
  ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...b0); ctx.lineTo(...a1); ctx.stroke(); ctx.setLineDash([]);
  const ah = aimHandle(); if (ah && !anim) { ctx.beginPath(); ctx.arc(ah[0], ah[1], 9, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); const an = Math.atan2(ah[1] - b0[1], ah[0] - b0[0]) + Math.PI / 2; for (const sd of [-1, 1]) { const q = (r, t) => { const lx = sd * r, x = ah[0] + lx * Math.cos(an) - t * Math.sin(an), y = ah[1] + lx * Math.sin(an) + t * Math.cos(an); return [x, y]; }; ctx.beginPath(); ctx.moveTo(...q(21, 0)); ctx.lineTo(...q(14, -5)); ctx.lineTo(...q(14, 5)); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); } }
  if (spreadPts && st.spread) for (const q of spreadPts) { const p = toScr(q.p[0], q.p[2]); ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, 7); ctx.fillStyle = q.end === 'water' || q.end === 'lost' ? 'rgba(213,55,47,.85)' : 'rgba(255,214,64,.8)'; ctx.fill(); }
  if (pred) trace(pred, Panels.power(st.pow / 100), 'rgba(0,0,0,.6)');
  if (anim) { const i = Math.min(anim.n - 1, Math.floor(anim.t / S.DT)) * 3, P = anim.r.path, p = toScr(P[i], P[i + 2]), gh = Math.max(0, P[i + 1] - C.ground(P[i], P[i + 2], P[i + 1] + 1)); ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill(); ctx.beginPath(); ctx.arc(p[0], p[1] - Math.min(60, gh * 1.2), 5.5, 0, 7); ctx.fillStyle = '#ffd640'; ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 1; ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(b0[0], b0[1], 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#d5372f'; ctx.stroke(); }
  // scale bar
  const units = [1, 2, 5, 10, 25, 50, 100, 200].find(u => u * view.s > 55) || 200; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(10, H - 30, units * view.s + 14, 22); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(17, H - 13); ctx.lineTo(17 + units * view.s, H - 13); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = '11px system-ui'; ctx.fillText(units + ' yd', 18, H - 17);
}
/* the ring at the end of the aim line: past the finish, but always on screen */
function aimHandle() {
  const b = toScr(st.pos[0], st.pos[2]), W = cv.clientWidth, H = cv.clientHeight, m = 26; if (b[0] < 0 || b[1] < 0 || b[0] > W || b[1] > H) return null; const far = toScr(st.pos[0] + Math.sin(st.aim * D2R) * 100, st.pos[2] + Math.cos(st.aim * D2R) * 100), L = Math.hypot(far[0] - b[0], far[1] - b[1]), u = [(far[0] - b[0]) / L, (far[1] - b[1]) / L];
  let t = grab && grab.k === 'aim' && grab.d ? grab.d : Math.max(60, Math.max(20, pred ? pred.total * 1.1 : 60) * view.s); for (const [k, lim] of [[0, W], [1, H]]) { if (u[k] > 1e-6) t = Math.min(t, (lim - m - b[k]) / u[k]); else if (u[k] < -1e-6) t = Math.min(t, (m - b[k]) / u[k]); } t = Math.max(30, t); return [b[0] + u[0] * t, b[1] + u[1] * t];
}
function trace(r, col, edge) {
  const P = r.path, cut = r.carryPos ? Math.round(r.carryPos[3] / S.DT) : P.length / 3; const line = (a, b, dash) => { ctx.beginPath(); for (let i = a; i <= b && i * 3 < P.length; i++) { const p = toScr(P[i * 3], P[i * 3 + 2]); i === a ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); } ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = edge; ctx.stroke(); ctx.setLineDash(dash); ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.stroke(); ctx.setLineDash([]); };
  line(0, cut, []); line(cut, P.length / 3 - 1, [2, 4]);
  for (const e of r.events) { const p = toScr(e.p[0], e.p[2]); ctx.beginPath(); ctx.arc(p[0], p[1], e.k === 'tree' ? 5 : 2.6, 0, 7); ctx.fillStyle = e.k === 'tree' ? '#ff9d2e' : '#fff'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#222'; ctx.stroke(); }
  const e = toScr(r.pos[0], r.pos[2]); ctx.beginPath(); ctx.arc(e[0], e[1], 7, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = edge; ctx.stroke(); ctx.lineWidth = 2.5; ctx.strokeStyle = r.holed ? '#58e07a' : r.end === 'water' || r.end === 'lost' ? '#ff6a5e' : '#ffd640'; ctx.stroke();
}
function contours(R, px) {
  const step = R > 260 ? 0 : R > 90 ? 5 : R > 35 ? 1 : .25; if (!step) return; const n = Math.min(110, Math.ceil(R * 2 / Math.max(.5, R / 50))), d = 2 * R / n, x0 = view.x - R, z0 = view.z - R, h = new Float64Array((n + 1) * (n + 1)); for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) h[k] = C.height(x0 + i * d, z0 + j * d);
  ctx.beginPath(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, a = h[k], b = h[k + 1], c = h[k + n + 2], e = h[k + n + 1], lo = Math.min(a, b, c, e), hi = Math.max(a, b, c, e); if (hi - lo > step * 12) continue; for (let L = Math.ceil(lo / step) * step; L < hi; L += step) { const p = [], X = x0 + i * d, Z = z0 + j * d, t = (u, v) => (L - u) / (v - u); if ((a < L) !== (b < L)) p.push([X + t(a, b) * d, Z]); if ((b < L) !== (c < L)) p.push([X + d, Z + t(b, c) * d]); if ((e < L) !== (c < L)) p.push([X + t(e, c) * d, Z + d]); if ((a < L) !== (e < L)) p.push([X, Z + t(a, e) * d]); for (let q = 0; q + 1 < p.length; q += 2) { ctx.moveTo(p[q][0], -p[q][1]); ctx.lineTo(p[q + 1][0], -p[q + 1][1]); } } }
  ctx.lineWidth = .8 * px; ctx.strokeStyle = 'rgba(20,30,14,.38)'; ctx.stroke();
  if (R < 90) { const g = R / 9; ctx.strokeStyle = 'rgba(16,42,92,.8)'; ctx.fillStyle = 'rgba(16,42,92,.8)'; ctx.lineWidth = 1.4 * px; for (let x = Math.ceil((view.x - R) / g) * g; x < view.x + R; x += g) for (let z = Math.ceil((view.z - R) / g) * g; z < view.z + R; z += g) { const s = C.slope(x, z, .6), m = Math.hypot(s[0], s[1]); if (m < .008) continue; const l = Math.min(1, m / .12) * g * .62 + g * .12, ux = -s[0] / m, uz = -s[1] / m, X = x + ux * l, Z = z + uz * l, w = g * .11; ctx.beginPath(); ctx.moveTo(x, -z); ctx.lineTo(X, -Z); ctx.stroke(); ctx.beginPath(); ctx.moveTo(X + ux * w, -(Z + uz * w)); ctx.lineTo(X - uz * w, -(Z + ux * w)); ctx.lineTo(X + uz * w, -(Z - ux * w)); ctx.fill(); } }
}
function drawProfile() {
  const dpr = window.devicePixelRatio || 1, W = pf.clientWidth, H = pf.clientHeight; if (!W) return; pf.width = W * dpr; pf.height = H * dpr; const g = pctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!pred) return;
  const P = pred.path, n = P.length / 3, ds = [0]; let lo = 1e9, hi = -1e9; const gr = []; for (let i = 0; i < n; i++) { if (i) ds.push(ds[i - 1] + Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 2] - P[i * 3 - 1])); const y = C.ground(P[i * 3], P[i * 3 + 2], P[i * 3 + 1] + 1); gr.push(y < -1e8 ? C.height(P[i * 3], P[i * 3 + 2]) : y); lo = Math.min(lo, gr[i]); hi = Math.max(hi, P[i * 3 + 1]); }
  const L = Math.max(4, ds[n - 1]), pad = 34, sx = d => pad + d / L * (W - pad - 12), sp = Math.max(4, hi - lo), sy = y => H - 18 - (y - lo) / sp * (H - 34); prof = { ds, P, gr, sx, L, pad, W };
  g.fillStyle = css('--ground'); g.beginPath(); g.moveTo(sx(0), H - 14); for (let i = 0; i < n; i++) g.lineTo(sx(ds[i]), sy(gr[i])); g.lineTo(sx(L), H - 14); g.fill();
  g.strokeStyle = css('--accent'); g.lineWidth = 2; g.beginPath(); for (let i = 0; i < n; i++) { const X = sx(ds[i]), Y = sy(P[i * 3 + 1]); i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke();
  for (const e of pred.events) if (e.k === 'tree') { const i = Math.min(n - 1, Math.round(e.t / S.DT)); g.beginPath(); g.arc(sx(ds[i]), sy(P[i * 3 + 1]), 4, 0, 7); g.fillStyle = '#f47230'; g.fill(); }
  g.fillStyle = css('--muted'); g.font = '11px system-ui'; g.fillText('+' + (hi - st.pos[1]).toFixed(0) + ' yd', 2, 12); g.textAlign = 'right'; g.fillText(L.toFixed(0) + ' yd', W - 6, H - 2); g.textAlign = 'left'; g.fillText('0', pad, H - 2);
}
let prof = null;
pf.addEventListener('pointermove', e => { if (!prof) return; const r = pf.getBoundingClientRect(), d = (e.clientX - r.left - prof.pad) / (prof.W - prof.pad - 12) * prof.L; let i = 0; while (i < prof.ds.length - 1 && prof.ds[i] < d) i++; $('profTip').textContent = prof.ds[i].toFixed(0) + ' yd along: ball ' + Math.max(0, prof.P[i * 3 + 1] - prof.gr[i] - S.R).toFixed(1) + ' yd above ground, ' + (i * S.DT).toFixed(1) + ' s'; });
pf.addEventListener('pointerleave', () => { $('profTip').textContent = 'Side view of the flight. Hover to read heights.'; });

/* ---------------------------------------------------------------- prediction + readouts */
function predict() {
  pred = S.simulate(C, shotNow()); needPred = false; spreadPts = null; const p = pin(), d0 = Math.hypot(p[0] - st.pos[0], p[2] - st.pos[2]), left = Math.hypot(p[0] - pred.pos[0], p[2] - pred.pos[2]), a = st.aim * D2R, off = (pred.pos[0] - st.pos[0]) * Math.cos(a) - (pred.pos[2] - st.pos[2]) * Math.sin(a);
  $('rCarry').textContent = fmt(pred.carry); $('rTotal').textContent = fmt(pred.total); $('rApex').textContent = fmt(pred.apex); $('rOff').textContent = Math.abs(off) < .5 ? 'on line' : fmt(Math.abs(off)) + (off > 0 ? ' right' : ' left'); $('rLeft').textContent = pred.holed ? 'in!' : left < 10 ? left.toFixed(1) : fmt(left);
  const trees = new Set(pred.events.filter(e => e.k === 'tree').map(e => e.tree)).size, skim = pred.events.some(e => e.k === 'skim');
  let m; if (pred.holed) m = 'In the hole.'; else if (pred.end === 'water') m = 'In the water: ball lost'; else if (pred.end === 'lost') m = 'Off course: ball lost'; else m = 'Stops ' + (pred.lie === 2 ? 'in tall grass' : onSurf(pred.surf));
  $('rMsg').textContent = m; $('rMsg').className = 'msg one ' + (pred.holed ? 'good' : pred.end !== 'rest' ? 'bad' : ''); $('rWarn').textContent = trees ? 'Hits ' + trees + (trees > 1 ? ' trees' : ' tree') + ', may vary' : skim ? 'Skims off the water' : '';
  const lie = C.lie(st.pos[0], st.pos[2]), c = S.CLUBS[st.club], use = curLie(), dh = p[1] - st.pos[1]; $('lieNow').textContent = S.SURF[C.surf(st.pos[0], st.pos[2])] + (lie === 2 ? ' + tall grass' : '') + (use ? ': ' + Math.round((1 - (use === 1 ? c.sand : c.grass)) * 100) + '% less power with the ' + st.club.toLowerCase() : ': no power penalty');
  $('toPin').textContent = d0.toFixed(d0 < 20 ? 1 : 0) + ' yd to the pin, ' + (Math.abs(dh) < .5 ? 'level' : Math.abs(dh).toFixed(0) + ' yd ' + (dh > 0 ? 'uphill' : 'downhill'));
  drawProfile(); dirty = true; clearTimeout(predict.t); predict.t = setTimeout(slowStuff, 260);
}
let job = 0;
const pause = () => new Promise(r => setTimeout(r, 0));
async function slowStuff() { const id = ++job; await whatIf(id); if (st.spread) await spread(id); }
async function whatIf(id) {
  const pw = [20, 40, 60, 80, 100], ct = st.club === 'Putter' ? ['Good', 'Topped', 'Ground'] : ['Good', 'Thin', 'Fat', 'Topped', 'Ground']; const cells = {}; let t = performance.now();
  for (const c of ct) for (const p of pw) { cells[c + p] = S.simulate(C, shotNow({ contact: c, power: S.CLUBS[st.club].max * p / 100 }), { rec: false }); if (performance.now() - t > 14) { await pause(); if (id !== job) return; t = performance.now(); } }
  $('wiHead').innerHTML = '<th>Power</th>' + ct.map(c => '<th>' + (c === 'Good' ? 'Good / Perfect' : c) + '</th>').join('');
  $('wiBody').innerHTML = pw.map(p => '<tr><th>' + p + '%</th>' + ct.map(c => { const r = cells[c + p]; return '<td><button data-c="' + c + '" data-p="' + p + '" title="Use this shot">' + (r.holed ? 'in!' : r.end === 'water' ? 'water' : r.end === 'lost' ? 'lost' : '<b>' + fmt(r.total) + '</b> <i>' + fmt(r.carry) + '</i>') + '</button></td>'; }).join('') + '</tr>').join('');
}
$('wiBody').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.contact = b.dataset.c; st.pow = +b.dataset.p; sync(); });
const driftCache = {};
function driftSamples(club, wait) { const k = club + wait; if (driftCache[k]) return driftCache[k]; const out = []; for (let n = 0; n < 160; n++) { const d = new S.Drift(club, 1); for (let i = 0; i < 150; i++) d.step(1 / 50); d.a = d.p = 0; for (let i = 0; i < wait * 50; i++) d.step(1 / 50); out.push([d.a, d.spin]); } return driftCache[k] = out; }
const drifted = (sh, s) => { const c = S.CLUBS[sh.club], m = c.spinMax * c.spinMul; return Object.assign({}, sh, { angle: Math.max(-c.angMax, Math.min(c.angMax, sh.angle + s[0])), spin: Math.max(-m, Math.min(m, sh.spin + s[1])) }); };
async function spread(id) {
  const ds = driftSamples(st.club, st.wait), out = [], sh = shotNow(); let t = performance.now(); for (let i = 0; i < 60; i++) { const r = S.simulate(C, drifted(sh, ds[i]), { rec: false, rng: Math.random }); out.push({ p: r.pos, end: r.end, holed: r.holed }); if (performance.now() - t > 14) { await pause(); if (id !== job) return; t = performance.now(); } }
  spreadPts = out; const p = pin(), m = out.map(o => o.end === 'water' || o.end === 'lost' ? 999 : Math.hypot(o.p[0] - p[0], o.p[2] - p[2])).sort((a, b) => a - b), lost = out.filter(o => o.end === 'water' || o.end === 'lost').length; $('spreadMsg').textContent = 'Of 60 swings with ' + st.wait.toFixed(1) + ' s of uncorrected drift: half finish within ' + (m[30] > 900 ? 'nowhere useful' : m[30].toFixed(0) + ' yd of the pin') + (lost ? ', ' + lost + ' lost' : '') + '.'; dirty = true;
}

/* ---------------------------------------------------------------- caddie */
let cadJob = 0;
const cadStop = () => { $('btnCaddie').disabled = false; $('cadMsg').textContent = 'The shot changed while I was working. Press again.'; };
async function caddie() {
  const id = ++cadJob, btn = $('btnCaddie'); btn.disabled = true; $('cadMsg').textContent = 'Trying every club from this lie…'; $('cadBody').innerHTML = ''; const p = pin(), d0 = Math.hypot(p[0] - st.pos[0], p[2] - st.pos[2]), direct = Math.atan2(p[0] - st.pos[0], p[2] - st.pos[2]) / D2R, lie = curLie(), rows = [];
  for (const club of Object.keys(S.CLUBS)) {
    const sf = C.surf(st.pos[0], st.pos[2]); if (club === 'Putter' ? (lie || d0 > 60) : (sf === 2 && d0 < 45)) continue; const c = S.CLUBS[club]; let aim = direct, best = null, sims = 0; const loft = Math.max(-5, TYP_LOFT[club] - st.stance * LOFT_PER_STANCE);
    const run = async (pw, am) => { const sh = shotNow({ club, power: pw, aim: am, loft, contact: 'Good', angle: 0, spin: 0 }), r = S.simulate(C, sh, { rec: false }); const miss = r.holed ? 0 : Math.hypot(r.pos[0] - p[0], r.pos[2] - p[2]) + (r.end === 'water' || r.end === 'lost' ? 500 : 0) + (r.lie ? 6 : 0) + (r.surf === 3 ? 6 : 0); const o = { club, pw, aim: am, r, miss, sh }; if (!best || miss < best.miss) best = o; if (++sims % 3 === 0) { await pause(); } return o; };
    for (let k = 0; k < 3; k++) { const n = k ? 6 : 14, lo = k ? best.pw - c.max * .06 / k : 0, hi = k ? best.pw + c.max * .06 / k : c.max; for (let i = 1; i <= n; i++) { const q = lo + (hi - lo) * i / n; if (q > c.max * .04 && q <= c.max) await run(q, aim); if (id !== cadJob) return cadStop(); } const r = best.r, br = Math.atan2(r.pos[0] - st.pos[0], r.pos[2] - st.pos[2]) / D2R; aim = best.aim + Math.max(-12, Math.min(12, norm(direct - br))); await run(best.pw, aim); }
    if (best.miss > 1 && d0 < 60) for (const da of [-1.2, -.5, .5, 1.2]) await run(best.pw, best.aim + da);
    const ds = driftSamples(club, st.wait), ms = []; for (let i = 0; i < 24; i++) { const r = S.simulate(C, drifted(Object.assign({}, best.sh, { power: Math.min(c.max, best.pw * (1 + (i % 5 - 2) * .02)) }), ds[i]), { rec: false, rng: Math.random }); ms.push(r.holed ? 0 : r.end === 'water' || r.end === 'lost' ? 400 : Math.hypot(r.pos[0] - p[0], r.pos[2] - p[2])); if (i % 3 === 0) await pause(); if (id !== cadJob) return cadStop(); } ms.sort((a, b) => a - b); best.typ = ms[12]; best.lost = ms.filter(m => m === 400).length / 24; rows.push(best);
  }
  rows.sort((a, b) => a.typ - b.typ); caddie.rows = rows; btn.disabled = false; $('cadMsg').textContent = 'Best first, judged on the typical miss once drift (' + st.wait.toFixed(1) + ' s) and ±4% power error are added. Click one to load it.';
  $('cadBody').innerHTML = rows.map((o, i) => { const da = norm(o.aim - direct); return '<tr data-i="' + i + '" tabindex="0"><th>' + o.club + '</th><td>' + Math.round(o.pw / S.CLUBS[o.club].max * 100) + '%</td><td>' + (Math.abs(da) < .3 ? 'at pin' : Math.abs(da).toFixed(1) + '° ' + (da > 0 ? 'right' : 'left')) + '</td><td>' + (o.r.holed ? 'in!' : o.miss >= 500 ? 'lost' : Math.hypot(o.r.pos[0] - p[0], o.r.pos[2] - p[2]).toFixed(1)) + '</td><td>' + (o.typ >= 400 ? 'mostly lost' : o.typ.toFixed(0)) + (o.lost > .08 && o.typ < 400 ? ' <span class="bad">' + Math.round(o.lost * 100) + '% lost</span>' : '') + '</td></tr>'; }).join('');
}
function useCaddie(e) { const tr = e.target.closest('tr'); if (!tr || !tr.dataset.i) return; const o = caddie.rows[+tr.dataset.i]; st.club = o.club; st.pow = Math.round(o.pw / S.CLUBS[o.club].max * 1000) / 10; st.aim = norm(o.aim); st.contact = 'Good'; st.angle = st.spin = 0; st.loftAuto = true; sync(); }
$('cadBody').addEventListener('click', useCaddie); $('cadBody').addEventListener('keydown', e => { if (e.key === 'Enter') useCaddie(e); }); $('btnCaddie').onclick = caddie;

/* ---------------------------------------------------------------- shots + round */
let shotNote = '';
function hit(over, note) {
  if (anim || !C) return; shotNote = note || ''; let sh = shotNow(over); if (st.drift && !over) sh = drifted(sh, driftSamples(st.club, st.wait)[Math.random() * 160 | 0]);
  const r = S.simulate(C, sh, { rng: st.rand ? Math.random : null }); lastShot = { pos: st.pos.slice(), aim: st.aim, hole: st.hole, strokes: st.round ? st.round.s[st.hole] : 0 }; if (st.round && st.mode === 'round') { st.round.s[st.hole]++; card(); }
  pred = r; drawProfile(); $('btnHit').disabled = $('btnPlay').disabled = true; anim = { r, t: 0, n: r.path.length / 3, last: performance.now(), sp: Math.max(1, r.t / 5) };
}
function landed(r) {
  anim = null; $('btnHit').disabled = $('btnPlay').disabled = false; if (shotNote) $('swLast').textContent = 'Last swing: ' + shotNote; Play.end(); if (st.gust) gust(); const rd = st.mode === 'round'; const mine = r.holed && r.events.some(e => e.k === 'holed' && e.hole === holes[st.hole].n); let m;
  if (mine) { if (rd) { st.round.done[st.hole] = true; const s = st.round.s[st.hole], d = s - holes[st.hole].par; m = 'Holed in ' + s + ' (' + (s === 1 ? 'ace' : d < -1 ? Math.abs(d) + ' under' : ['birdie', 'par', 'bogey', 'double bogey'][d + 1] || '+' + d) + ').'; } else m = 'Holed.'; }
  else if (r.end !== 'rest') m = (r.end === 'water' ? 'Water' : r.holed ? 'That is another hole' : 'Lost ball') + ': one stroke, play again from here.';
  else { st.pos = S.place(C, r.pos[0], r.pos[2], r.pos[1] + .5); const p = pin(); st.aim = Math.atan2(p[0] - st.pos[0], p[2] - st.pos[2]) / D2R; const d = Math.hypot(p[0] - st.pos[0], p[2] - st.pos[2]); m = 'Went ' + r.total.toFixed(0) + ' yd. ' + d.toFixed(d < 20 ? 1 : 0) + ' yd to go, ' + onSurf(C.surf(st.pos[0], st.pos[2])) + '.'; if (d < 25 && C.surf(st.pos[0], st.pos[2]) === 2) { st.club = 'Putter'; st.contact = 'Good'; st.pow = 40; } st.angle = st.spin = 0; st.loftAuto = true; }
  $('shotMsg').textContent = m; $('cadBody').innerHTML = ''; $('cadMsg').textContent = ''; card(); sync(); if (r.end === 'rest') { const e = toScr(st.pos[0], st.pos[2]); if (rd || e[0] < 30 || e[1] < 30 || e[0] > cv.clientWidth - 30 || e[1] > cv.clientHeight - 30) fit(); } save();
  if (mine && rd && !st.round.done.every(Boolean)) { const nx = st.round.done.findIndex((d, i) => !d && i > st.hole); setTimeout(() => goHole(nx < 0 ? st.round.done.findIndex(d => !d) : nx), 1600); }
  if (mine && rd && st.round.done.every(Boolean)) $('shotMsg').textContent += ' Round finished: ' + st.round.s.reduce((a, b) => a + b, 0) + ' strokes.';
}
function goHole(i) { if (anim) { $('hole').value = st.hole; return; } Play.end(); st.hole = i; const h = holes[i], t = h.tee || [h.p[0] - 12, 0, h.p[2]]; st.pos = S.place(C, t[0], t[2]); st.aim = Math.atan2(h.p[0] - t[0], h.p[2] - t[2]) / D2R; st.angle = st.spin = 0; const d = Math.hypot(h.p[0] - t[0], h.p[2] - t[2]); st.club = d > 215 ? 'Driver' : d > 170 ? 'Hybrid' : d > 85 ? 'Iron' : 'Wedge'; st.pow = 80; st.contact = 'Good'; st.loftAuto = true; $('hole').value = i; $('shotMsg').textContent = h.par ? 'Hole ' + h.n + ', par ' + h.par + ', ' + d.toFixed(0) + ' yd.' : ''; $('cadBody').innerHTML = ''; $('cadMsg').textContent = ''; sync(); fit(); card(); save(); }
function card() {
  const on = st.mode === 'round'; $('cardWrap').hidden = !on; if (!on || !st.round) return; const H = holes.slice(0, 9), r = st.round; let tot = 0, par = 0; H.forEach((h, i) => { if (r.done[i]) { tot += r.s[i]; par += h.par; } });
  $('cardT').innerHTML = '<tr><th>Hole</th>' + H.map((h, i) => '<th class="' + (i === st.hole ? 'cur' : '') + '"><button data-h="' + i + '">' + h.n + '</button></th>').join('') + '<th>Total</th></tr><tr><th>Par</th>' + H.map(h => '<td>' + h.par + '</td>').join('') + '<td>34</td></tr><tr><th>Strokes</th>' + H.map((h, i) => '<td class="' + (r.done[i] ? (r.s[i] < h.par ? 'under' : r.s[i] > h.par ? 'over' : '') : 'open') + '">' + (r.s[i] || '·') + '</td>').join('') + '<td><b>' + r.s.reduce((a, b) => a + b, 0) + '</b></td></tr>'; const d = tot - par; $('cardSum').textContent = r.done.some(Boolean) ? 'Through ' + r.done.filter(Boolean).length + ': ' + (d === 0 ? 'level par' : (d > 0 ? '+' : '') + d) : 'No holes finished yet';
}
$('cardT').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !anim) goHole(+b.dataset.h); });
const newRound = () => ({ s: Array(9).fill(0), done: Array(9).fill(false) });
function save() { try { localStorage.setItem('ngg-sim', JSON.stringify({ hole: st.hole, mode: st.mode, round: st.round, pos: st.pos, mph: st.mph, windTo: st.windTo, wait: st.wait, diff: st.diff, live: st.live, gust: st.gust })); } catch (e) { /* private mode: nothing to do */ } }
$('btnHit').onclick = () => { Play.end(); hit(); }; $('btnPlay').onclick = () => Play.begin();
const undo = $('btnUndo').onclick = () => { if (!lastShot || anim) return false; Play.end(); st.hole = lastShot.hole; st.pos = lastShot.pos; st.aim = lastShot.aim; if (st.round && st.mode === 'round') { st.round.s[st.hole] = lastShot.strokes; st.round.done[st.hole] = false; } lastShot = null; $('hole').value = st.hole; $('shotMsg').textContent = 'Last shot undone.'; card(); sync(); fit(); save(); return true; };
$('btnNew').onclick = () => { if (anim) return; st.round = newRound(); goHole(0); }; $('btnPlus').onclick = () => { st.round.s[st.hole]++; card(); save(); }; $('btnMinus').onclick = () => { st.round.s[st.hole] = Math.max(0, st.round.s[st.hole] - 1); card(); save(); }; $('btnDone').onclick = () => { st.round.done[st.hole] = !st.round.done[st.hole]; card(); save(); };
$('mode').onchange = e => { if (anim) { e.target.value = st.mode; return; } Play.end(); st.mode = e.target.value; if (st.mode === 'round' && !st.round) st.round = newRound(); if (st.mode === 'round' && st.hole > 8) return goHole(0); if (st.mode === 'round') goHole(st.hole); card(); save(); };
$('hole').onchange = e => goHole(+e.target.value);

/* ---------------------------------------------------------------- controls */
const bind = (id, key, after) => { const n = $(id + 'N'), r = $(id) || n; const set = v => { if (!isFinite(v)) return; st[key] = Math.max(+r.min, Math.min(+r.max, v)); if (after) after(); sync(); }; if (r !== n) r.oninput = () => set(+r.value); if (n) n.onchange = () => set(+n.value); };
bind('pow', 'pow'); bind('loft', 'loft', () => { st.loftAuto = false; }); bind('stance', 'stance', () => { st.loftAuto = true; }); bind('angle', 'angle'); bind('spin', 'spin'); bind('mph', 'mph'); bind('wait', 'wait');
$('clubs').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.club = b.dataset.v; st.loftAuto = true; const c = S.CLUBS[st.club]; st.angle = Math.max(-c.angMax, Math.min(c.angMax, st.angle)); const m = c.spinMax * c.spinMul * 10; st.spin = Math.max(-m, Math.min(m, st.spin)); if (st.club === 'Putter' && /Thin|Fat/.test(st.contact)) st.contact = 'Good'; sync(); };
$('contacts').onclick = e => { const b = e.target.closest('button'); if (b) { st.contact = b.dataset.v; sync(); } };
$('lie').onchange = e => { st.lie = e.target.value; sync(); }; $('loftReset').onclick = () => { st.loftAuto = true; st.stance = 0; sync(); }; $('faceReset').onclick = () => { st.angle = st.spin = 0; sync(); };
$('oRand').onchange = e => { st.rand = e.target.checked; }; $('oDrift').onchange = e => { st.drift = e.target.checked; }; $('oSpread').onchange = e => { st.spread = e.target.checked; $('spreadMsg').textContent = ''; sync(); }; $('oSlope').onchange = $('oTrees').onchange = () => { dirty = true; };
$('btnFit').onclick = fit; $('btnAimPin').onclick = () => { const p = pin(); st.aim = Math.atan2(p[0] - st.pos[0], p[2] - st.pos[2]) / D2R; sync(); }; $('btnIn').onclick = () => zoom(1.4); $('btnOut').onclick = () => zoom(1 / 1.4); $('btnGreen').onclick = () => { const p = pin(); view.x = p[0]; view.z = p[2]; view.s = Math.min(cv.clientWidth, cv.clientHeight) / 34; dirty = true; };
const gust = () => { const a = (Math.random() * 2 - 1) * 9, b = (Math.random() * 2 - 1) * 9; st.mph = Math.hypot(a, b) * 2.5; st.windTo = Math.atan2(a, b) / D2R; sync(); }; $('btnGust').onclick = gust; $('oGust').onchange = e => { st.gust = e.target.checked; if (st.gust) gust(); save(); }; $('btnCalm').onclick = () => { st.mph = 0; sync(); };
const dial = $('dial'); const setDial = e => { const r = dial.getBoundingClientRect(), a = Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) / D2R; st.windTo = norm(a + st.aim); if (st.mph < 1) st.mph = 10; sync(); };
dial.onpointerdown = e => { dial.setPointerCapture(e.pointerId); setDial(e); }; dial.onpointermove = e => { if (dial.hasPointerCapture(e.pointerId)) setDial(e); }; dial.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { st.windTo = norm(st.windTo + (e.key === 'ArrowLeft' ? -5 : 5)); e.preventDefault(); e.stopPropagation(); sync(); } };
const setV = (id, v, d) => { const r = $(id), n = $(id + 'N'); if (r) r.value = v; if (n && document.activeElement !== n) n.value = (+v).toFixed(d); };
function sync() {
  const c = S.CLUBS[st.club]; if (st.loftAuto) st.loft = Math.max(-5, TYP_LOFT[st.club] - st.stance * (st.club === 'Putter' ? 8 : LOFT_PER_STANCE)); st.aim = norm(st.aim); st.windTo = norm(st.windTo);
  for (const b of $('clubs').children) b.setAttribute('aria-pressed', b.dataset.v === st.club); for (const b of $('contacts').children) { b.setAttribute('aria-pressed', b.dataset.v === st.contact); b.disabled = st.club === 'Putter' && /Thin|Fat/.test(b.dataset.v); }
  const m = +(c.spinMax * c.spinMul * 10).toFixed(1); $('spinN').min = -m; $('spinN').max = m; $('spinN').disabled = m === 0; $('angleN').min = -c.angMax; $('angleN').max = c.angMax;
  setV('pow', st.pow, 0); setV('loft', st.loft, 1); setV('stance', st.stance, 2); setV('angle', st.angle, 1); setV('spin', st.spin, 1); setV('mph', st.mph, 0); setV('wait', st.wait, 1); $('lie').value = st.lie; $('powRaw').textContent = (c.max * st.pow / 100).toFixed(1) + ' of ' + c.max;
  $('oneSide').textContent = st.angle === 0 ? 'square' : st.angle > 0 ? 'left' : 'right'; $('curve').textContent = Math.abs(st.spin) < .05 ? 'none' : st.spin > 0 ? 'left' : 'right';
  const bs = backspin(), bt = bs === null ? '--' : (bs ? '≈ ' : '') + String(bs).replace('-', '−').replace(/(\d)(\d{3})$/, '$1,$2') + ' rpm'; $('bspin').textContent = bt;
  if (C) Panels.draw(st, curLie(), st.club === 'Driver' && C.surf(st.pos[0], st.pos[2]) === 6, bt); $('pow').style.setProperty('--now', Panels.power(st.pow / 100)); $('needle').firstElementChild.style.fill = Panels.wind(st.mph);
  const rel = norm(st.windTo - st.aim); $('needle').setAttribute('transform', 'rotate(' + rel + ')'); $('needle').style.opacity = st.mph < .5 ? .25 : 1; const al = Math.cos(rel * D2R) * st.mph, cr = Math.sin(rel * D2R) * st.mph; $('windTxt').textContent = st.mph < .5 ? 'Calm' : [Math.abs(al) > .5 ? Math.abs(al).toFixed(0) + ' mph ' + (al > 0 ? 'helping' : 'into you') : '', Math.abs(cr) > .5 ? Math.abs(cr).toFixed(0) + ' mph to the ' + (cr > 0 ? 'right' : 'left') : ''].filter(Boolean).join(', '); dial.setAttribute('aria-valuenow', rel.toFixed(0));
  if (C) { const r = aimRel(); setV('aim', r, 1); if (Math.abs(r) < .05) $('aimN').value = '0.0'; $('aimTxt').textContent = Math.abs(r) < .05 ? 'at the pin' : Math.abs(r).toFixed(1) + '° ' + (r > 0 ? 'left' : 'right') + ' of the pin'; }
  needPred = true; if ($('btnCaddie').disabled) cadJob++;
}
const pinDir = () => { const p = pin(); return Math.atan2(p[0] - st.pos[0], p[2] - st.pos[2]) / D2R; }, aimRel = () => norm(pinDir() - st.aim), setAim = v => { if (isFinite(v)) { st.aim = norm(pinDir() - v); sync(); } };
$('aim').oninput = () => setAim(+$('aim').value); $('aimN').onchange = () => setAim(+$('aimN').value);
document.querySelectorAll('[data-aim]').forEach(b => { const go = () => setAim(Math.round((aimRel() + +b.dataset.aim) * 10) / 10); let t = 0, held = false; const off = () => { clearTimeout(t); clearInterval(t); }; b.onpointerdown = () => { held = true; go(); t = setTimeout(() => { t = setInterval(go, 70); }, 350); }; b.onpointerup = b.onpointerleave = b.onpointercancel = off; b.oncontextmenu = e => e.preventDefault(); b.onclick = () => { if (!held) go(); held = false; }; });
/* hold to repeat, used by the phone power buttons */
document.querySelectorAll('[data-pow]').forEach(b => { const go = () => { st.pow = Math.max(1, Math.min(100, Math.round(st.pow) + +b.dataset.pow)); sync(); }; let t = 0, held = false; const off = () => { clearTimeout(t); clearInterval(t); }; b.onpointerdown = () => { held = true; go(); t = setTimeout(() => { t = setInterval(go, 60); }, 350); }; b.onpointerup = b.onpointerleave = b.onpointercancel = off; b.oncontextmenu = e => e.preventDefault(); b.onclick = () => { if (!held) go(); held = false; }; });
/* phone: bottom tabs show one group of controls at a time */
function mtab(t) { document.querySelectorAll('[data-m]').forEach(e => e.classList.toggle('moff', !e.dataset.m.split(' ').includes(t))); document.querySelectorAll('#mnav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); if (pred) drawProfile(); }
if (document.documentElement.classList.contains('mobile')) { $('mnav').onclick = e => { const b = e.target.closest('button'); if (!b) return; mtab(b.dataset.t); const top = document.querySelector('.mapbox').offsetTop; scrollTo(0, top); }; mtab('shot'); }
const nudge = (k, f) => { f = f || 1; const c = S.CLUBS[st.club], m = c.spinMax * c.spinMul * 10; if (k === 'A' || k === 'D') st.angle = Math.max(-c.angMax, Math.min(c.angMax, st.angle + (k === 'A' ? 1 : -1) * f)); else st.spin = Math.max(-m, Math.min(m, st.spin + (k === 'Q' ? .1 : -.1))); sync(); };
Panels.init({ hold: (k, v) => Play.steer(k.toLowerCase(), v), get: () => Object.assign({}, st), key: k => { if (!Play.on) nudge(k); }, set: o => { if (Play.on) return; const c = S.CLUBS[st.club], m = c.spinMax * c.spinMul * 10, cl = (v, a) => Math.max(-a, Math.min(a, v)); if ('angle' in o) st.angle = cl(o.angle, c.angMax); if ('spin' in o) st.spin = cl(o.spin, m); if ('stance' in o) st.stance = cl(o.stance, 1); if ('loft' in o) st.loft = Math.max(-10, Math.min(75, o.loft)); if ('auto' in o) st.loftAuto = o.auto; sync(); } });
/* map pointer: drag the ball, drag to pan, click to aim, wheel or pinch to zoom */
const TOUCH = document.documentElement.classList.contains('mobile') || matchMedia('(pointer: coarse)').matches ? 30 : 20, ptr = new Map(); const onAim = p => { const h = !anim && aimHandle(); return h && Math.hypot(p[0] - h[0], p[1] - h[1]) < TOUCH; };
function zoom(f, sx, sy) { if (sx === undefined) { sx = cv.clientWidth / 2; sy = cv.clientHeight / 2; } const a = toWorld(sx, sy); view.s = Math.max(.6, Math.min(140, view.s * f)); const b = toWorld(sx, sy); view.x += a[0] - b[0]; view.z += a[1] - b[1]; dirty = true; }
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0014), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
cv.onpointerdown = e => { if (!C) return; cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top]; ptr.set(e.pointerId, p); const b = toScr(st.pos[0], st.pos[2]); grab = { k: !anim && Math.hypot(p[0] - b[0], p[1] - b[1]) < TOUCH - 4 ? 'ball' : onAim(p) ? 'aim' : $('oPlace').checked && !anim ? 'place' : 'pan', s: p, moved: false }; };
cv.onpointermove = e => { const r = cv.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], q = ptr.get(e.pointerId); if (!q) { hover(p); return; } if (ptr.size === 2) { const o = [...ptr.entries()].find(x => x[0] !== e.pointerId)[1], d0 = Math.hypot(q[0] - o[0], q[1] - o[1]), d1 = Math.hypot(p[0] - o[0], p[1] - o[1]); if (d0 > 5) zoom(d1 / d0, (p[0] + o[0]) / 2, (p[1] + o[1]) / 2); grab.moved = true; } else if (grab) { if (Math.hypot(p[0] - grab.s[0], p[1] - grab.s[1]) > 4) grab.moved = true; if (grab.moved) { if (grab.k === 'aim') { const w = toWorld(...p); grab.d = Math.hypot(p[0] - toScr(st.pos[0], st.pos[2])[0], p[1] - toScr(st.pos[0], st.pos[2])[1]); st.aim = Math.atan2(w[0] - st.pos[0], w[1] - st.pos[2]) / D2R; sync(); } else if (grab.k === 'ball') { const w = toWorld(...p); st.pos = S.place(C, w[0], w[1]); sync(); } else { const a = toWorld(...q), b = toWorld(...p); view.x += a[0] - b[0]; view.z += a[1] - b[1]; dirty = true; } } } ptr.set(e.pointerId, p); };
cv.onpointerup = cv.onpointercancel = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (!grab || !p) return; if (!grab.moved && e.type === 'pointerup' && !anim) { const w = toWorld(...p); if (grab.k === 'place') { st.pos = S.place(C, w[0], w[1]); const q = pin(); st.aim = Math.atan2(q[0] - w[0], q[2] - w[1]) / D2R; $('oPlace').checked = false; sync(); } else if (grab.k === 'pan') { st.aim = Math.atan2(w[0] - st.pos[0], w[1] - st.pos[2]) / D2R; sync(); } } if (grab.k === 'ball') save(); if (!ptr.size) { grab = null; dirty = true; } };
function hover(p) { if (!C) return; const b = toScr(st.pos[0], st.pos[2]); cv.style.cursor = onAim(p) || Math.hypot(p[0] - b[0], p[1] - b[1]) < 16 ? 'grab' : ''; const w = toWorld(...p), s = C.slope(w[0], w[1], .6), g = Math.hypot(s[0], s[1]) * 100, wy = C.waterAt(w[0], w[1]), h = C.height(w[0], w[1]); $('hov').textContent = (wy > h ? 'Water' : S.SURF[C.surf(w[0], w[1])] + (C.tall(w[0], w[1]) ? ' + tall grass' : '')) + ' · ' + Math.hypot(w[0] - st.pos[0], w[1] - st.pos[2]).toFixed(0) + ' yd from ball · ' + (h - st.pos[1] >= 0 ? '+' : '−') + Math.abs(h - st.pos[1]).toFixed(1) + ' yd height · slope ' + g.toFixed(0) + '%'; }
/* swing-it-yourself mode (play.js) */
const onTee = () => st.club === 'Driver' && C.surf(st.pos[0], st.pos[2]) === 6;
Play.init({ st, ready: () => !!C && !anim, lie: curLie, tee: onTee, undo: () => undo(), club: d => { const b = [...$('clubs').children]; b[(b.findIndex(x => x.dataset.v === st.club) + d + b.length) % b.length].click(); }, aim: v => { st.aim = norm(st.aim + v); if (!Play.on) sync(); else if (st.live && st.diff !== 2) dirty = true; else needPred = true; }, hit, save, fit, fresh: () => { needPred = true; sync(); }, path: o => { if (anim) return; pred = S.simulate(C, shotNow(o)); dirty = true; },
  draw: o => Panels.draw(Object.assign({}, st, { angle: o.angle, spin: o.spin, contact: 'Good', anim: o }), curLie(), onTee(), '') });
document.addEventListener('keydown', e => { if ($('simTab').hidden || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || (/BUTTON|TR|SUMMARY/.test(e.target.tagName) && /^( |Enter)$/.test(e.key)) || e.ctrlKey || e.metaKey || e.altKey) return; const f = e.shiftKey ? .1 : 1; if (e.key === 'ArrowLeft') st.aim -= f; else if (e.key === 'ArrowRight') st.aim += f; else if (e.key === 'ArrowUp') st.pow = Math.min(100, st.pow + f); else if (e.key === 'ArrowDown') st.pow = Math.max(1, st.pow - f); else if (/^[adqe]$/i.test(e.key)) nudge(e.key.toUpperCase(), e.shiftKey ? .1 : 1); else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat && !Play.on) e.key === ' ' ? Play.begin() : hit(); return; } else return; e.preventDefault(); sync(); });
function loop(now) { if (anim) { anim.t += Math.min(.1, (now - anim.last) / 1000) * anim.sp; anim.last = now; dirty = true; if (anim.t >= anim.r.t) landed(anim.r); } if (C && needPred && !anim && !$('simTab').hidden) predict(); if (dirty && base && !$('simTab').hidden) { dirty = false; draw(); } requestAnimationFrame(loop); }
new ResizeObserver(() => { dirty = true; if (pred) drawProfile(); }).observe(cv);
function tab(name) { if (!anim) Play.end(); for (const t of ['sim', 'doc']) { $(t + 'Tab').hidden = t !== name; $('tb-' + t).setAttribute('aria-selected', t === name); } dirty = true; if (name === 'doc' && window.Doc) window.Doc.show(); if (name === 'sim' && pred) drawProfile(); window.scrollTo(0, 0); }
$('tb-sim').onclick = () => tab('sim'); $('tb-doc').onclick = () => tab('doc');

(async function () {
  try {
    const meta = JSON.parse($('course-meta').textContent), buf = await inflate($('course-bin').textContent.trim()); C = new S.Course(meta, buf); holes = C.holes; $('hole').innerHTML = holes.map((h, i) => '<option value="' + i + '">' + (h.par ? 'Hole ' + h.n + ' · par ' + h.par : 'Extra: ' + String(h.n).replace(/([a-z])([A-Z0-9])/g, '$1 $2')) + '</option>').join('');
    await pause(); base = bake(); let sv = null; try { sv = JSON.parse(localStorage.getItem('ngg-sim')); } catch (e) { sv = null; }
    if (sv && sv.pos) { Object.assign(st, { mode: sv.mode, round: sv.round, mph: sv.mph, windTo: sv.windTo, wait: sv.wait || 1, diff: [0, 1, 2].includes(sv.diff) ? sv.diff : 1, live: sv.live !== false, gust: !!sv.gust }); $('oGust').checked = st.gust; goHole(sv.hole || 0); st.pos = sv.pos; const p = pin(); st.aim = Math.atan2(p[0] - st.pos[0], p[2] - st.pos[2]) / D2R; $('mode').value = st.mode; sync(); fit(); card(); } else goHole(0);
    $('loading').remove(); window.App = { st, view, sync, fit, goHole, hit, caddie, get course() { return C; }, get pred() { return pred; }, get anim() { return anim; }, get spread() { return spreadPts; }, toScr }; requestAnimationFrame(loop);
  } catch (e) { $('loading').textContent = 'The course could not be loaded: ' + e.message + '. This page needs a current version of Chrome, Edge, Firefox or Safari.'; console.error(e); }
})();
})();
