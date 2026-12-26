/* The game's two swing panels, redrawn as controls. Geometry, colour stops and the shot-line formula are the game's own (Spin.cs, ClubSwing.cs). */
(function () {
'use strict';
const S = window.Sim, NS = 'http://www.w3.org/2000/svg', D = Math.PI / 180, $ = id => document.getElementById(id);
const mk = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const POWER = [[0, 0, 43, 255], [.321, 0, 255, 21], [.588, 255, 241, 0], [.771, 255, 174, 0], [.944, 255, 0, 0], [1, 255, 0, 210]];
const WIND = [[0, 159, 159, 159], [.091, 0, 139, 209], [.285, 0, 255, 21], [.559, 255, 241, 0], [.724, 255, 174, 0], [1, 255, 0, 0]];
const SIDE = [[0, 247, 186, 0], [.5, 255, 255, 255], [1, 116, 251, 234]]; // right = gold, left = teal
const grad = (g, t) => { t = Math.max(0, Math.min(1, t)); let i = 1; while (i < g.length - 1 && g[i][0] < t) i++; const a = g[i - 1], b = g[i], f = (t - a[0]) / (b[0] - a[0]); return 'rgb(' + [1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * f)).join(',') + ')'; };
const SHAPE = { Straight: ['#7cff7c', '#cdffbf', '#37ff00'], Slice: ['#ff5947', '#ffa17c', '#ff4800'], Hook: ['#ff5947', '#ffa17c', '#ff4800'], Draw: ['#ffed6b', '#ffe07c', '#ff9800'], Fade: ['#5dccff', '#7cfffe', '#009cff'] };
const ARC = { Driver: .5, Hybrid: .75, Iron: 1, Wedge: 1.5, Putter: 1 };
/* ---- top view: face angle, club path, curved shot line. 62 px per panel unit, ball at (90,122) */
const K = 62, BX = 90, BY = 122, CY = BY + 1.079 * K;
let H = null; // handlers from app.js
const top = $('spinPanel'), side = $('swingPanel'), T = {}, V = {};
const HEAD = { // top view, face along y = 0, body behind it (down), hosel towards the golfer on the left
  Driver: 'M-30-2C-10-6 18-6 28 0C36 14 30 38 6 42C-16 44-30 26-30-2Z', Hybrid: 'M-30-2C-10-5 18-5 27 0C32 10 24 26 4 28C-14 28-24 16-30-2Z',
  Iron: 'M-32-3L26-3C31 0 30 10 22 11L-20 9C-28 8-34 4-32-3Z', Wedge: 'M-32-3L22-4C32-3 33 14 24 17L-18 11C-28 9-34 4-32-3Z', Putter: 'M-25-3H25V9H-25Z' };
function build() {
  const df = mk('defs', {}, top); const g = mk('linearGradient', { id: 'pathG', x1: 0, y1: 0, x2: 0, y2: 1 }, df); mk('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }, g); mk('stop', { offset: .4, 'stop-color': '#fff', 'stop-opacity': .2 }, g); mk('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, g);
  T.path = mk('rect', { x: -10, y: -8, width: 20, height: 128, fill: 'url(#pathG)' }, top);
  T.line = mk('path', { fill: 'none', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: .95 }, top); mk('circle', { cx: BX, cy: BY, r: 10, fill: '#fff' }, top);
  T.arc = mk('g', {}, top); T.arcL = mk('path', { fill: 'none', stroke: '#74fbea', 'stroke-width': 6, opacity: .55 }, T.arc); T.arcR = mk('path', { fill: 'none', stroke: '#f7ba00', 'stroke-width': 6, opacity: .55 }, T.arc);
  const p = (s, r) => [Math.sin(s * D) * r, -Math.cos(s * D) * r].map(v => v.toFixed(1)).join(' '); T.arcL.setAttribute('d', 'M' + p(-38, 50) + 'A50 50 0 0 1 0 -50'); T.arcR.setAttribute('d', 'M0 -50A50 50 0 0 1 ' + p(38, 50));
  T.gf = mk('path', { d: 'M0-43V-59', stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round' }, T.arc); T.gp = mk('path', { d: 'M0 0l-6 9h12z', fill: '#fff' }, top); T.club = mk('g', { style: 'cursor:grab' }, top); T.head = mk('path', { fill: '#fff' }, T.club); mk('rect', { x: -40, y: -10, width: 80, height: 58, fill: 'transparent' }, T.club); T.face = mk('path', { d: 'M-22-2H22', stroke: '#ff0000', 'stroke-width': 4, 'stroke-linecap': 'round' }, T.club); T.guide = mk('path', { d: 'M0-8V-58', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '10 6', opacity: .8 }, T.club); T.knob = mk('circle', { cx: 0, cy: -50, r: 8, 'stroke-width': 2, stroke: '#1b241c', style: 'cursor:grab' }, T.club); T.pad = mk('circle', { cx: 0, cy: -50, r: 20, fill: 'transparent', style: 'cursor:grab' }, T.club);
  for (const [k, x, y, d, f] of [['Q', 14, 196, 'M-9 0L3-9V-4H9V4H3V9Z', '#74fbea'], ['E', 166, 196, 'M9 0L-3-9V-4H-9V4H-3V9Z', '#f7ba00'], ['A', 14, 152, 'M-9 7L-4-9L0-4Q5-8 9-7V-1Q5-1 4 1L8 6Z', '#74fbea'], ['D', 166, 152, 'M9 7L4-9L0-4Q-5-8-9-7V-1Q-5-1-4 1L-8 6Z', '#f7ba00']]) { const b = mk('g', { transform: `translate(${x} ${y})`, style: 'cursor:pointer', 'data-key': k }, top); const up = k === 'A' || k === 'D'; mk('rect', { x: x < 90 ? -90 : -18, y: up ? -56 : -16, width: 108, height: 84, fill: 'transparent' }, b); // reaches past the panel edge so a thumb can find it
    mk('path', { d, fill: f }, b); const t = mk('text', { y: 21, 'text-anchor': 'middle', fill: '#cfd8c8', 'font-size': 10 }, b); t.textContent = k; }
  T.shape = mk('text', { x: BX, y: 16, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 800, 'letter-spacing': 1 }, top);
  // side view: 58 px per panel unit, flipped so panel y goes up
  V.ground = mk('rect', { x: 0, width: 210, height: 40 }, side); V.gt = mk('text', { x: 6, y: 236, fill: '#fff', 'font-size': 10, opacity: .75 }, side);
  V.man = mk('g', { style: 'cursor:ew-resize' }, side); mk('rect', { x: -30, y: -70, width: 60, height: 185, fill: 'transparent' }, V.man); mk('circle', { cy: -39, r: 9.5, fill: '#6f7a6d' }, V.man); mk('path', { d: 'M-21-14Q-21-27-9-27H9Q21-27 21-14V42Q21 48 15 48V108Q15 114 8.500 114Q2 114 2 108V56H-2V108Q-2 114-8.500 114Q-15 114-15 108V48Q-21 48-21 42Z', fill: '#6f7a6d' }, V.man);
  V.arm = mk('path', { fill: 'none', stroke: '#bcbcbc', 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: .9 }, side);
  V.club = mk('g', {}, side); V.shaft = mk('path', { stroke: '#e8e8e8', 'stroke-width': .045, 'stroke-linecap': 'round' }, V.club); V.head = mk('path', { fill: '#fff' }, V.club); V.face = mk('path', { stroke: '#ff0000', 'stroke-width': .05, 'stroke-linecap': 'round' }, V.club); V.hand = mk('rect', { x: -.1, y: -.2, width: .2, height: .4, rx: .07, fill: '#fff' }, V.club);
  V.tee = mk('path', { fill: '#9f9c93' }, side); V.arrow = mk('g', { style: 'cursor:grab' }, side); mk('rect', { x: 0, y: -13, width: 84, height: 26, fill: 'transparent' }, V.arrow); mk('path', { d: 'M10-3H58V-9L74 0L58 9V3H10Z', fill: '#fff', opacity: .8 }, V.arrow); V.ball = mk('circle', { r: 5.6, fill: '#fff', stroke: '#1b241c' }, side); V.txt = mk('text', { fill: '#fff', 'font-size': 13, 'font-weight': 700, x: 204, y: 18, 'text-anchor': 'end' }, side); V.rpm = mk('text', { fill: '#cfd8c8', 'font-size': 11, x: 204, y: 33, 'text-anchor': 'end' }, side); V.con = mk('text', { x: 6, y: 18, 'font-size': 13, 'font-weight': 800 }, side);
  drag(); }
/* side geometry: club-head points relative to the hands, from the scene */
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)], loc = p => rot(p[0] - 4.32, p[1] + 1.85, 34.38 * D);
const HC = { Driver: [[3.3236, -3.3321], [3.3841, -3.1917], [3.2992, -3.391], 20], Hybrid: [[3.3832, -3.3126], [3.4081, -3.1845], [3.3703, -3.4], 24.37], Iron: [[3.3476, -3.2105], [3.3573, -3.0405], [3.3609, -3.388], 36.56], Wedge: [[3.3792, -3.1643], [3.2766, -2.9937], [3.3967, -3.3915], 49], Putter: [[3.3917, -3.2205], [3.4805, -3.1283], [3.3737, -3.2844], 3] };
const U = 58, X0 = 4.461 - 1.62, Y0 = -.27, sx = x => (x - X0) * U, sy = y => (Y0 - y) * U;
const GROUND = [['#6f8f5a', 'clean lie'], ['#b7ae93', 'bunker'], ['#35603b', 'tall grass']], CON = { Perfect: '#ffee39', Good: '#6dff45', Thin: '#ffeb00', Fat: '#e479ff', Topped: '#ff7a45', Ground: '#ff7e83' };
function draw(st, lie, tee, rpm) {
  if (!T.club) build(); const c = S.CLUBS[st.club], spin = st.spin / 10, nm = S.shotName(st.club, st.angle, spin), sh = SHAPE[nm];
  // LineUpdate(): arc whose bend grows with spin, turned by the face angle
  const num = Math.PI * .7 * ARC[st.club], s = Math.abs(spin) < 1e-5 ? 1e-5 : -spin, w = num * Math.abs(s), r = 1.72 / w; let d = ''; for (let i = 0; i < 20; i++) { const f = Math.pow(i / 19, 2) * w, a = r * (1 - Math.cos(f)) * Math.sign(s) * 3.1, b = r * Math.sin(f), an = st.angle * D, x = a * Math.cos(an) - b * Math.sin(an), y = a * Math.sin(an) + b * Math.cos(an); d += (i ? 'L' : 'M') + (BX + x * K).toFixed(1) + ' ' + (BY - y * K).toFixed(1); }
  T.line.setAttribute('d', d); T.line.setAttribute('stroke', sh[0]); T.shape.textContent = nm.toUpperCase(); T.shape.setAttribute('fill', sh[0]);
  const off = c.spinMul ? -spin / c.spinMul : 0, cx = BX + off * K; T.club.setAttribute('transform', `translate(${cx} ${CY}) rotate(${-st.angle})`); T.arc.setAttribute('transform', `translate(${cx} ${CY})`); T.head.setAttribute('d', HEAD[st.club]); T.path.setAttribute('transform', `translate(${BX} ${BY}) rotate(${-Math.atan2(off, 1.079) / D})`);
  // swinging: marks for the planned face and path
  const lv = st.anim, vis = (e, v) => { e.style.display = v ? '' : 'none'; }; vis(T.line, !(lv && lv.hideLine)); if (lv && lv.hideLine) T.shape.textContent = ''; vis(T.gf, lv); vis(T.gp, lv && lv.plan.spin !== null && c.spinMul && c.spinMax); if (lv) { T.gf.setAttribute('transform', `rotate(${-lv.plan.angle})`); T.gp.setAttribute('transform', `translate(${BX - (lv.plan.spin || 0) / 10 / (c.spinMul || 1) * K} ${CY + 48})`); }
  T.knob.setAttribute('fill', grad(SIDE, .5 + st.angle / c.angMax / 2));
  $('angleN').style.color = grad(SIDE, .5 + st.angle / c.angMax / 2); $('spinN').style.color = grad(SIDE, .5 + (c.spinMax ? spin / c.spinMax / 2 : 0));
  // side view at the moment of impact
  const gy = sy(-3.9994); V.ground.setAttribute('y', gy); V.ground.setAttribute('fill', GROUND[lie][0]); V.gt.textContent = GROUND[lie][1]; const h = HC[st.club], L = loc(h[0]), P = loc(h[1]), Q = loc(h[2]), a0 = (st.loft - h[3]) * D, by = tee ? -3.837 : -3.927, lift = { Thin: .13, Topped: .2, Fat: -.2, Ground: -.34 }[st.contact] || 0, l = rot(...L, a0), m = 4.446 + st.stance * .8, bk0 = lv ? lv.back * D : 0, a = a0 - bk0 * 1.35, h0 = [4.461 - .1 - l[0], by - l[1] + lift], hr = rot(h0[0] - m, h0[1] + 1.222, -bk0), hands = [m + hr[0], hr[1] - 1.222];
  V.man.setAttribute('transform', `translate(${sx(m)} ${sy(-1.35)})`); V.arm.setAttribute('d', `M${sx(m) - 14} ${sy(-1.05)}L${sx(hands[0])} ${sy(hands[1])}L${sx(m) + 14} ${sy(-1.05)}`);
  V.club.setAttribute('transform', `translate(${sx(hands[0])} ${sy(hands[1])}) scale(${U} ${-U}) rotate(${a / D})`); V.shaft.setAttribute('d', `M0 0L${P[0] - .1} ${P[1]}`); const bk = st.club === 'Driver' ? .5 : st.club === 'Hybrid' ? .4 : st.club === 'Putter' ? .3 : .12; V.face.setAttribute('d', `M${P[0]} ${P[1]}L${Q[0]} ${Q[1]}`); V.head.setAttribute('d', `M${P[0]} ${P[1]}L${Q[0]} ${Q[1]}L${Q[0] - bk * .7} ${Q[1] + .02}Q${Q[0] - bk * 1.25} ${Q[1] + .06} ${P[0] - bk * .6} ${P[1] - .03}Z`);
  V.ball.setAttribute('cx', sx(4.461)); V.ball.setAttribute('cy', sy(by)); V.tee.setAttribute('d', tee ? `M${sx(4.461) - 4} ${sy(by) + 5}h8l-3 6h-2z` : ''); V.arrow.setAttribute('transform', `translate(${sx(4.461)} ${sy(by)}) rotate(${-st.loft})`); V.txt.textContent = st.loft.toFixed(1) + '°'; V.rpm.textContent = rpm || ''; vis(V.arrow, !lv); vis(V.txt, !lv); vis(V.rpm, !lv); if (lv) { V.con.textContent = lv.con === 'Good' ? 'Good Contact' : lv.con === 'Ground' ? 'Hit Ground' : lv.con; V.con.setAttribute('fill', CON[lv.con] || '#fff'); return; }
  V.con.textContent = st.contact === 'Good' ? 'Good Contact' : st.contact === 'Ground' ? 'Hit Ground' : st.contact; V.con.setAttribute('fill', CON[st.contact]);
}
const at = (svg, e) => { const r = svg.getBoundingClientRect(), v = svg.viewBox.baseVal; return [(e.clientX - r.left) / r.width * v.width, (e.clientY - r.top) / r.height * v.height]; };
function drag() {
  let g = null; const start = (el, k) => { el.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const sv = el.ownerSVGElement; sv.setPointerCapture(e.pointerId); g = { k, sv, p: at(sv, e), v: H.get() }; }); };
  start(T.knob, 'face'); start(T.pad, 'face'); start(T.club, 'path'); start(V.man, 'stance'); start(V.arrow, 'loft');
  for (const sv of [top, side]) { sv.addEventListener('pointermove', e => { if (!g || g.sv !== sv) return; const p = at(sv, e), v = g.v, c = S.CLUBS[v.club];
      if (g.k === 'face') { const off = c.spinMul ? -v.spin / 10 / c.spinMul : 0; H.set({ angle: Math.round(-Math.atan2(p[0] - BX - off * K, Math.max(6, CY - p[1])) / D * 2) / 2 }); }
      else if (g.k === 'path') H.set({ spin: Math.round((v.spin - (p[0] - g.p[0]) / K * c.spinMul * 10) * 10) / 10 });
      else if (g.k === 'stance') H.set({ stance: Math.round((v.stance + (p[0] - g.p[0]) / U / .8) * 20) / 20, auto: true });
      else H.set({ loft: Math.round(Math.atan2(+V.ball.getAttribute('cy') - p[1], Math.max(4, p[0] - +V.ball.getAttribute('cx'))) / D * 2) / 2, auto: false }); });
    sv.addEventListener('pointerup', () => { g = null; }); sv.addEventListener('pointercancel', () => { g = null; }); }
  top.querySelectorAll('[data-key]').forEach(b => b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); const k = b.dataset.key, id = e.pointerId, steer = H.hold(k, true); if (!steer) H.key(k); const t = steer ? 0 : setInterval(() => H.key(k), 90), off = u => { if (u.pointerId !== id) return; clearInterval(t); if (steer) H.hold(k, false); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); }; addEventListener('pointerup', off); addEventListener('pointercancel', off); }));
}
window.Panels = { draw, init: h => { H = h; }, power: t => grad(POWER, t), wind: mph => grad(WIND, mph / 37.5), side: t => grad(SIDE, t), CON };
})();
