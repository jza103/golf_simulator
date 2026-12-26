/* The controller swing. The right stick pushes the hands, the club follows, and contact, power and launch angle come from where the club head really is.
   Port of ClubSwing.cs (Update, FixedUpdate, UpdatePower, DetectShot), 50 steps a second, in the panel's own units. */
(function (root) {
'use strict';
const S = root.Sim || (typeof require === 'function' ? require('./sim.js') : null), D = Math.PI / 180, DT = .02;
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)], loc = p => rot(p[0] - 4.32, p[1] + 1.85, 34.38 * D);
/* club-face centre, top edge and bottom edge from the scene, loft when upright, height that counts as digging in, how much higher the golfer stands */
const HC = { Driver: [[3.3236, -3.3321], [3.3841, -3.1917], [3.2992, -3.391], 20, -4.1099, .2], Hybrid: [[3.3832, -3.3126], [3.4081, -3.1845], [3.3703, -3.4], 24.37, -4.2018, .125], Iron: [[3.3476, -3.2105], [3.3573, -3.0405], [3.3609, -3.388], 36.56, -4.2018, 0], Wedge: [[3.3792, -3.1643], [3.2766, -2.9937], [3.3967, -3.3915], 49, -4.2018, 0], Putter: [[3.3917, -3.2205], [3.4805, -3.1283], [3.3737, -3.2844], 3, -4.1099, 0] };
const PUSH = 3, REACH = [.5, 1.7], BALL_X = 4.461, BALL_R = .0891, GROUND = -3.9994, WAIT = .5;
const near = (a, b, p) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) < BALL_R; };
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

const kneeFor = (club, v) => Math.max(-.3 - HC[club][5], Math.min(.3 - HC[club][5], v));
class Body {
  constructor(club, o) {
    o = o || {}; const r = o.rng || Math.random, h = HC[club], f = r() * 2 * Math.PI, d = club === 'Putter' ? [4.12, -2.25] : [3.32, -1.85];
    this.club = club; this.c = S.CLUBS[club]; this.h = h; this.pts = [loc(h[0]), loc(h[1]), loc(h[2])]; this.lie = o.lie || 0; this.ball = [BALL_X, o.tee ? -3.837 : -3.927];
    this.p = [d[0] + Math.cos(f) * .04, d[1] + Math.sin(f) * .04]; this.v = [0, 0]; this.rv = 0; this.wait = WAIT; this.can = true; this.t = 0; this.sp = []; this.P = 0; this.last = null; this.over = false; this.stand(o.stance || 0, o.knee || 0); this.wait = WAIT;
    this.th = Math.atan2(this.cen[1] - this.p[1], this.cen[0] - this.p[0]) - 90 * D;
  }
  /* golfer forward or back (-1 to 1) and up or down. The game's limit is 0.3 either way from level, and driver and hybrid already start above level */
  stand(stance, knee) { knee = kneeFor(this.club, knee); const x = 4.446 + stance * .8; if (this.cen && Math.abs(x - this.cen[0]) > .001) this.wait = WAIT; this.cen = [x, -1.222 + this.h[5] + knee]; }
  at(l, th, p) { const r = rot(l[0], l[1], th); return [p[0] + r[0], p[1] + r[1]]; }
  /* one physics step. x, y: the stick after its dead zone. Returns a hit, a miss or null */
  step(x, y) {
    const c = this.c, p = this.p, v = this.v, cen = this.cen; this.t += DT; this.wait -= DT;
    const mv = [p[0] + x * PUSH - cen[0], p[1] + y * PUSH - cen[1]], mm = Math.hypot(mv[0], mv[1]) || 1, cl = Math.max(REACH[0], Math.min(REACH[1], mm)) / mm;
    for (const k of [0, 1]) v[k] += (cen[k] + mv[k] * cl - p[k]) * c.accel * DT;
    const m = Math.hypot(v[0], v[1]), mx = c.vmax * DT; if (m > mx) { v[0] *= mx / m; v[1] *= mx / m; } v[0] *= 1 - c.fric * DT; v[1] *= 1 - c.fric * DT;
    const drag = this.lie && this.at(this.pts[2], this.th, p)[1] < (this.lie === 1 ? -3.9449 : -3.5879) && v[0] > 0; if (drag) for (const k of [0, 1]) v[k] *= 1 - c.fric * DT * (this.lie === 1 ? 3 : 2);
    p[0] += v[0]; p[1] += v[1];
    const d = wrap(Math.atan2(cen[1] - p[1], cen[0] - p[0]) - 90 * D - this.th); this.rv = Math.min(20, (this.rv + Math.abs(d) / D * 10 * DT) * Math.exp(-5 * DT)); if (drag) this.rv *= Math.exp(-5 * DT); this.th += d * Math.min(1, this.rv * DT);
    const q = this.pts.map(l => this.at(l, this.th, p)), last = this.last; this.last = q; if (!last) return null;
    this.sp.push([this.t, Math.hypot(q[0][0] - last[0][0], q[0][1] - last[0][1]) / DT]); while (this.t - this.sp[0][0] > c.sample) this.sp.shift();
    this.P = Math.min(c.max, this.sp.reduce((a, s) => a + s[1], 0) / this.sp.length * c.powerMult);
    return this.touch(q, last);
  }
  touch(q, last) {
    const b = this.ball, h = this.h; if (this.wait > 0 || q[0][0] < last[0][0]) { if (q[0][0] < b[0] - .3) this.over = false; return null; }
    if (q[1][1] < GROUND && Math.abs(q[0][0] - b[0]) < .25) { const was = this.can; this.can = false; this.over = true; return was ? { type: 'Ground', P: this.P, loft: h[3] + this.th / D } : null; } this.can = true;
    for (let k = 1; k <= 40; k++) {
      const f = k / 40, ip = i => [last[i][0] + (q[i][0] - last[i][0]) * f, last[i][1] + (q[i][1] - last[i][1]) * f], T = ip(1), B = ip(2); if (!near(T, B, b)) continue;
      let ty = 'Good'; if (B[1] > b[1]) ty = (B[1] - b[1]) / .09 > .5 ? 'Topped' : 'Thin'; else if (B[1] < h[4] || T[1] <= b[1]) ty = 'Fat'; else if (!this.lie && Math.abs(Math.hypot(b[0] - B[0], b[1] - B[1]) - Math.hypot(b[0] - T[0], b[1] - T[1])) < .05) ty = 'Perfect';
      if (this.club === 'Putter' && (ty === 'Fat' || ty === 'Thin')) ty = 'Good'; this.over = true; this.wait = WAIT; /* the game reads the launch angle at the end of the step, before it moves the club back to the ball */ return { type: ty, P: this.P, loft: h[3] + this.th / D };
    }
    if (!this.over && q[0][0] > b[0] + .3 && last[0][0] <= b[0] + .3) { this.over = true; return { type: 'Miss', P: this.P, loft: 0 }; }
    return null;
  }
}
/* the game's stick: a round dead zone applied twice, so nothing below about 23% tilt and full from about 87% */
const dz = m => m <= .125 ? 0 : m >= .925 ? 1 : (m - .125) / .8;
const round = (x, y, n) => { const m = Math.hypot(x, y); if (m < 1e-6) return [0, 0]; let r = m; for (let i = 0; i < n; i++) r = dz(r); return [x / m * r, y / m * r]; };
const axis = v => Math.sign(v) * dz(Math.abs(v));
/* where to hold the stick back for a given power: power % when held at 8, 9, 10 and 11 o'clock */
const HOLD = { Driver: [45, 67, 83, 99], Hybrid: [47, 70, 87, 99], Iron: [44, 63, 80, 94], Wedge: [48, 67, 83, 95] };
function holdAt(club, pw) { const t = HOLD[club]; if (!t || pw < t[0] - 6) return null; if (pw <= t[0]) return 210; for (let i = 0; i < 3; i++) if (pw <= t[i + 1]) return 210 - 30 * (i + (pw - t[i]) / (t[i + 1] - t[i])); return 120; }
/* seconds from there to 3:30 that made the most clean hits, held at 8, 9, 10 and 11 o'clock */
const SWEEP = { Driver: [.05, .25, .35, .4], Hybrid: [.1, .3, .4, .45], Iron: [.05, .3, .45, .5], Wedge: [.05, .3, .5, .6], Putter: [.1, .5, .75, .75] };
/* the same with the golfer raised all the way, which needs a slower sweep. Heights in between, and below level, follow the line through the two */
const RAISED = { Driver: [.15, .275, .375, .425], Hybrid: [.275, .4, .475, .55], Iron: [.35, .5, .575, .65], Wedge: [.425, .6, .675, .775], Putter: [.725, .875, .85, .85] };
function sweepFor(club, deg, knee) { const q = Math.max(0, Math.min(3, (210 - deg) / 30)), i = Math.min(2, Math.floor(q)), at = t => t[i] + (t[i + 1] - t[i]) * (q - i), n = at(SWEEP[club]), k = knee ? kneeFor(club, knee) / kneeFor(club, 1) : 0; return Math.max(.05, n + (at(RAISED[club]) - n) * k); }
const clock = deg => { const m = Math.round((((90 - deg) / 30 % 12) + 12) % 12 * 12) * 5 % 720; return (Math.floor(m / 60) || 12) + ':' + String(m % 60).padStart(2, '0'); };
/* read a swing back from the stick: tr = [[seconds, x, y], ...] up to impact */
function review(tr) {
  const n = tr.length - 1; if (n < 3) return null; const mag = i => Math.hypot(tr[i][1], tr[i][2]), ang = i => Math.atan2(tr[i][2], tr[i][1]) / D, gap = (a, b) => Math.abs(wrap((a - b) * D) / D);
  if (mag(n) < .2) return null; const end = ang(n); let i = n, top = -1;
  for (; i > 0; i--) { if (tr[i][1] > -.25 || mag(i) < .4) continue; let j = i; while (j > 0 && tr[i][0] - tr[j][0] < .05) j--; if (mag(j) > .4 && gap(ang(i), ang(j)) < 5) { top = i; break; } }
  if (top < 0) return { end, push: mag(n) }; let k = top; while (k < n && !(tr[k][1] > 0 && mag(k) > .5 && gap(ang(k), end) < 15)) k++;
  return { back: ang(top), end, sweep: tr[k][0] - tr[top][0], push: mag(n) };
}
const api = { Body, HC, loc, round, axis, holdAt, sweepFor, kneeFor, clock, review, DT, HOLD }; root.Stick = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
