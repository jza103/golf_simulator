/* Swing it yourself. Face, path and drift are the game's own rules (sim.js Drift). On keys and touch, power and contact replace the game's mouse swing with hold, let go, tap.
   With a controller the right stick swings the club with the game's own physics (stick.js). */
(function () {
'use strict';
const S = window.Sim, $ = id => document.getElementById(id), root = document.documentElement;
/* contact windows in milliseconds either side of impact: Easy, Normal, Hard */
const WIN = [{ perfect: 32, good: 90, edge: 160 }, { perfect: 20, good: 56, edge: 110 }, { perfect: 16, good: 44, edge: 90 }];
const T0 = -720, T1 = 230; // span of the contact strip, ms
const contactAt = (ms, diff, club, lie) => {
  const w = WIN[diff], a = Math.abs(ms), c = a <= w.perfect ? (lie ? 'Good' : 'Perfect') : a <= w.good ? 'Good' : a <= w.edge ? (ms < 0 ? 'Fat' : 'Thin') : ms < 0 ? 'Ground' : 'Topped';
  return club === 'Putter' && /Fat|Thin/.test(c) ? 'Good' : c; // the game does this too
};
/* power while holding: climbs, waits a moment at full, comes back down, repeats */
const level = (t, club) => { const up = club === 'Putter' ? 2.1 : 1.45, w = .25, c = 2 * (up + w), f = t % c, e = v => Math.pow(v, 1.25); return f < up ? e(f / up) : f < up + w ? 1 : f < 2 * up + w ? e((2 * up + w - f) / up) : 0; };
const downTime = pw => 700 - 1.8 * pw; // ms from letting go to impact: 0.70 s soft, 0.52 s full

let A = null, on = false, phase = '', d = null, last = 0, t0 = 0, pw = 0, tImp = 0, ms = null, con = '', note = '', acc = 0, pathT = 0, scroll = 0, spaceDown = false;
const key = { a: 0, d: 0, q: 0, e: 0 };
const st = () => A.st, say = t => { if ($('swMsg').textContent !== t) $('swMsg').textContent = t; };
const touch = root.classList.contains('mobile');
const HOLD = touch ? 'Square the face, then hold Swing' : 'Square the face (A, D), then hold Space';
const clearKeys = () => { for (const k in key) key[k] = 0; };
/* every way of steering ends up here: keys, buttons and the arrows in the picture. Returns false when not swinging */
const steer = (k, v) => { if (!on) return false; key[k] = v && phase !== 'done' && phase !== 'help' ? 1 : 0; return true; };
const lights = () => { document.querySelectorAll('[data-hold]').forEach(b => b.classList.toggle('down', !!key[b.dataset.hold])); document.querySelectorAll('#spinPanel [data-key]').forEach(b => { b.style.opacity = !on || key[b.dataset.key.toLowerCase()] || ({ A: -lx, D: lx, Q: -trg, E: trg })[b.dataset.key] > .1 ? '' : .6; }); };
const seen = (v, k) => { k = k || (pad ? 'ngg-padhow' : 'ngg-howto'); try { if (v) localStorage.setItem(k, '1'); return localStorage.getItem(k); } catch (e) { return '1'; } };
function help(open) { if (open ? phase !== 'stance' : phase !== 'help') return; phase = open ? 'help' : 'stance'; $('swHelp').hidden = !open; clearKeys(); if (!open) seen(true); }
const narrow = () => matchMedia('(max-width:980px)').matches;

/* ---------------- controller: same buttons as the game, and the real stick swing from stick.js */
const K = window.Stick; let pad = false, gpI = -1, was = [], body = null, bAcc = 0, prv = null, stick = [0, 0], lx = 0, trg = 0, trace = [], shown = [], head = [], practice = false, knee = 0, aimV = 3, latch = false, flash = 0, rev = null, watching = false;
const pads = () => { try { return Array.from(navigator.getGamepads()).filter(p => p && p.connected && p.axes.length >= 4); } catch (e) { return []; } };
const DEF = 'Hold the right stick back, then sweep through';
function newBody() { const s = st(); body = new K.Body(s.club, { lie: A.lie(), tee: A.tee(), stance: s.stance, knee }); bAcc = 0; prv = null; trace = []; head = []; }
function usePad(v) { if (pad === v) return; pad = v; root.classList.toggle('padmode', v); if (!on) return; con = ''; flash = 0; if (v) { newBody(); say(DEF); if (!seen(0, 'ngg-padhow')) help(true); } else { body = null; if (phase === 'help') help(false); say(HOLD); } if (narrow()) A.fit(); }
function poll(dt) {
  const all = pads(); if (!all.length) { was = []; stick = [0, 0]; lx = trg = 0; if (pad) usePad(false); return; }
  const live = document.hasFocus() && !document.hidden, busy = p => p.buttons.some(b => b.pressed) || p.axes.slice(0, 4).some(a => Math.abs(a) > .3), g = all.find(p => p.index === gpI && busy(p)) || all.find(busy) || all.find(p => p.index === gpI) || all[0]; if (g.index !== gpI) { gpI = g.index; was = []; }
  const val = i => live && g.buttons[i] ? Math.max(g.buttons[i].value || 0, +g.buttons[i].pressed) : 0, now = g.buttons.map((b, i) => val(i) > .5), hit = i => now[i] && !was[i], ax = i => live ? g.axes[i] : 0; // a page in the background must not swing while the real game is being played
  stick = K.round(ax(2), -ax(3), 2); lx = K.axis(ax(0)); const mv = K.round(ax(0), -ax(1), 1), lt = val(6), rt = val(7); trg = lt && rt ? 0 : rt - lt;
  if (on && !pad && (phase === 'stance' || phase === 'help') && (Math.hypot(stick[0], stick[1]) > .2 || Math.abs(lx) > .2 || now.some(Boolean))) { usePad(true); was = now; return; }
  const a = hit(0), b = hit(1), aim = (now[5] ? 1 : 0) - (now[4] ? 1 : 0), r3 = hit(11), l3 = hit(10); was = now;
  if (phase === 'help') { if (a || b) help(false); return; }
  if (!on ? !A.ready() || $('simTab').hidden : phase !== 'stance') return;
  if (aim) { aimV += (50 - aimV) * Math.min(1, dt * .3); A.aim(aim * aimV * dt); } else aimV = 3;
  if (b) { const again = on; if (A.undo() && again) begin(true); return; }
  if (a) { if (on) end(); else begin(true); return; }
  if (Math.abs(mv[1]) < .1) latch = false; if (now[2] && !latch && Math.abs(mv[1]) > .3) { latch = true; A.club(mv[1] > 0 ? -1 : 1); if (on) { const c = S.CLUBS[st().club]; d.c = c; d.a = Math.max(-c.angMax, Math.min(c.angMax, d.a)); d.p = Math.max(-c.spinMax, Math.min(c.spinMax, d.p)); zones(); newBody(); } }
  if (!on) return;
  if (r3) { practice = !practice; flash = 0; con = ''; }
  if (now[3]) { const s = st(), top = s.club === 'Putter' ? .5 : 1, go = .6 * dt; if (Math.abs(mv[0]) > .3) s.stance = Math.max(-top, Math.min(top, s.stance + Math.sign(mv[0]) * go / .8)); if (Math.abs(mv[1]) > .3) knee = K.kneeFor(s.club, knee + Math.sign(mv[1]) * go); if (l3) s.stance = knee = 0; body.stand(s.stance, knee); }
}
/* one frame of the stick swing */
function swingStep(dt, now) {
  trace.push([now / 1000, stick[0], stick[1]]); while (trace.length > 2 && now / 1000 - trace[0][0] > 4) trace.shift(); bAcc += dt;
  while (bAcc >= K.DT) { bAcc -= K.DT; prv = { p: body.p.slice(), th: body.th }; const h = body.step(stick[0], stick[1]); head.push(body.last[0].slice()); if (head.length > 13) head.shift(); if (h && touched(h, now)) return; }
}
function touched(h, now) {
  const s = st(), c = S.CLUBS[s.club], p = h.P / c.max * 100; if (h.type === 'Miss' && p < 4) return false; rev = K.review(trace); shown = trace.slice(-150); coach(h.type, s.club);
  if (h.type === 'Miss' || practice) { con = h.type; flash = now + 2600; say(h.type === 'Miss' ? 'Over the ball. No stroke, go again.' : 'Practice: ' + (con === 'Ground' ? 'hit ground' : con) + ', ' + p.toFixed(0) + '%, launch ' + h.loft.toFixed(0) + '°'); return false; }
  pw = p; strike(0, h); return true;
}
function coach(type, club) {
  const r = rev, low = type === 'Ground' || type === 'Fat', high = /Thin|Topped|Miss/.test(type), back = r && r.back !== undefined ? (r.back + 360) % 360 : undefined; let t = '';
  if (!r) { $('pcA').textContent = ''; $('pcB').textContent = low ? 'The club dropped too low.' : ''; return; }
  const want = K.sweepFor(club, back === undefined ? 180 : back, knee), w = want.toFixed(2) + ' s'; $('pcA').textContent = back === undefined ? 'No backswing, finish ' + K.clock(r.end) : K.clock(back) + ' to ' + K.clock(r.end) + ' in ' + r.sweep.toFixed(2) + ' s';
  if (r.push < .95 && (low || high)) t = 'Push all the way to the rim as you swing through.';
  else if (low) t = 'Too low. ' + (r.sweep > want + .07 ? 'The sweep was slow: aim for about ' + w + '.' : r.end < -20 ? 'Finish higher, nearer 3:30.' : 'Sweep a little quicker.');
  else if (high) t = 'Too high. ' + (r.end > -10 ? 'Finish lower, nearer 3:30.' : back !== undefined && r.sweep < want - .07 ? 'The sweep was rushed: aim for about ' + w + '.' : 'Dip lower through the bottom.');
  else t = 'Clean contact.'; $('pcB').textContent = t;
}
let V = null; const el = (t, a, p) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; }, RIM = 44, pol = (deg, r) => [Math.cos(deg * Math.PI / 180) * r, -Math.sin(deg * Math.PI / 180) * r];
function dial(now) {
  const v = $('stickView'); if (!V) { V = {}; el('circle', { r: RIM, fill: '#18201a', stroke: '#465a4c', 'stroke-width': 2 }, v); for (const [deg, t] of [[210, '8'], [180, '9'], [150, '10'], [120, '11'], [-15, '3:30']]) { const a = pol(deg, RIM - 5), b = pol(deg, RIM + 1), c = pol(deg, RIM + (deg < 0 ? 12 : 9)); el('path', { d: 'M' + a + 'L' + b, stroke: '#b5c0b1', 'stroke-width': 2 }, v); el('text', { x: c[0], y: c[1] + 3.5, 'text-anchor': 'middle', 'font-size': 10, fill: '#b5c0b1' }, v).textContent = t; }
    V.goal = el('circle', { r: 6, fill: 'none', stroke: '#fff', 'stroke-width': 2.5 }, v); V.line = el('path', { fill: 'none', stroke: '#ffc200', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, v); V.dot = el('circle', { r: 5, fill: '#fff' }, v); }
  const s = st(), h = K.holdAt(s.club, s.pow), pts = q => q.map((p, i) => (i ? 'L' : 'M') + (p[1] * RIM).toFixed(1) + ' ' + (-p[2] * RIM).toFixed(1)).join(''), moving = phase !== 'done' && Math.hypot(stick[0], stick[1]) > .05; V.goal.style.display = h === null ? 'none' : ''; if (h !== null) { const p = pol(h, RIM); V.goal.setAttribute('cx', p[0]); V.goal.setAttribute('cy', p[1]); }
  V.line.setAttribute('d', pts(moving ? trace.filter(p => now / 1000 - p[0] < 1.2) : shown)); V.line.setAttribute('opacity', moving ? 1 : .6); V.dot.setAttribute('cx', stick[0] * RIM); V.dot.setAttribute('cy', -stick[1] * RIM);
  if (!rev) { $('pcA').textContent = h === null ? 'Short tap, then through' : 'Hold back at ' + K.clock(h) + ' for ' + s.pow.toFixed(0) + '%'; $('pcB').textContent = h === null ? 'About 0.2 s toward 8:00, then to 3:30.' : 'Then sweep under to 3:30 in about ' + K.sweepFor(s.club, h, knee).toFixed(2) + ' s.'; }
}
function bodyPose() { const f = Math.min(1, bAcc / K.DT), q = prv && phase !== 'done' ? prv : body, p = [0, 1].map(k => q.p[k] + (body.p[k] - q.p[k]) * f); return { p, th: q.th + (body.th - q.th) * f, cen: body.cen, stick, push: Math.hypot(stick[0], stick[1]), trail: head, pow: body.P / S.CLUBS[st().club].max }; }
function watch() { if (watching || !pads().length) return; watching = true; if (!st().swung) $('swLast').textContent = 'Controller ready: press A (or Cross) to step up.'; let t = performance.now(); const go = n => { if (!pads().length) { watching = false; if (!on) poll(0); return; } if (!on) poll(Math.min(.05, (n - t) / 1000)); t = n; requestAnimationFrame(go); }; requestAnimationFrame(go); }

function begin(byPad) {
  if (on || !A || !A.ready()) return; const s = st(), c = S.CLUBS[s.club]; on = true; phase = 'stance'; con = ''; ms = null; note = ''; clearKeys(); spaceDown = false; pad = !!byPad; practice = false; flash = 0; root.classList.toggle('padmode', pad); if (pad) newBody();
  d = new S.Drift(s.club, s.diff); d.a = s.angle; d.p = c.spinMul && s.diff !== 2 ? -s.spin / 10 / c.spinMul : 0;
  const card = document.querySelector('.game'); scroll = window.scrollY; card.style.minHeight = narrow() ? '' : card.offsetHeight + 'px'; root.classList.add('swinging'); $('swingBox').hidden = false; $('diff').value = s.diff; $('oLive').checked = s.live;
  if (document.activeElement) document.activeElement.blur(); zones(); say(pad ? DEF : HOLD);
  if (narrow()) A.fit(); else { const r = card.getBoundingClientRect(), need = $('swingBox').getBoundingClientRect().bottom + 12 - innerHeight; if (need > 0) window.scrollBy(0, Math.min(need, r.top - 8)); }
  last = performance.now(); acc = 0; pathT = 0; if ((touch || pad) && !seen()) help(true); requestAnimationFrame(tick);
}
function end() {
  if (!on) return; on = false; phase = ''; clearKeys(); lights(); $('swHelp').hidden = true; root.classList.remove('swinging', 'padmode'); pad = false; body = null; $('swingBox').hidden = true; document.querySelector('.game').style.minHeight = ''; window.scrollTo(0, scroll); A.fresh(); if (narrow()) A.fit();
}
function zones() {
  const s = st(), w = WIN[s.diff], C = window.Panels.CON, pc = v => ((v - T0) / (T1 - T0) * 100).toFixed(2) + '%', put = s.club === 'Putter', lie = A.lie(), z = [[T0, -w.edge, '#5a3336'], [-w.edge, -w.good, put ? C.Good : C.Fat], [-w.good, -w.perfect, C.Good], [-w.perfect, w.perfect, lie ? C.Good : C.Perfect], [w.perfect, w.good, C.Good], [w.good, w.edge, put ? C.Good : '#b9a200'], [w.edge, T1, C.Topped]];
  $('mCon').style.background = 'linear-gradient(90deg,' + z.map(q => q[2] + ' ' + pc(q[0]) + ' ' + pc(q[1])).join(',') + ')';
}
/* one button: press and hold, let go, press again */
function press(t) {
  if (phase === 'stance') { phase = 'back'; t0 = t; con = ''; ms = null; }
  else if (phase === 'down') { const e = t - tImp; if (t - t0 < 140) return; strike(e); }
}
function release(t) {
  if (phase !== 'back') return; pw = level((t - t0) / 1000, st().club) * 100; if (pw < 3) { phase = 'stance'; say('Too short. Hold it longer.'); return; }
  phase = 'down'; t0 = t; tImp = t + downTime(pw);
}
function strike(e, h) {
  const s = st(), c = S.CLUBS[s.club], m = c.spinMax * c.spinMul; ms = e; con = h ? h.type : contactAt(e, s.diff, s.club, A.lie()); if (h) ms = null; phase = 'done'; const spin = Math.max(-m, Math.min(m, d.spin));
  const a = Math.abs(d.a) < .05 ? 'face square' : 'face ' + Math.abs(d.a).toFixed(1) + '° ' + (d.a > 0 ? 'left' : 'right'), p = Math.abs(spin) < .005 ? '' : ', spin ' + Math.abs(spin * 10).toFixed(1) + (spin > 0 ? ' left' : ' right');
  note = (con === 'Ground' ? 'Hit ground' : con) + ', ' + pw.toFixed(0) + '%, ' + a + p; say(note); clearKeys(); paint(performance.now()); s.swung = true; A.hit(Object.assign({ power: c.max * pw / 100, angle: d.a, spin, contact: con }, h ? { loft: h.loft } : null), note);
}
function tick(now) {
  if (!on) return; const dt = Math.min(.05, (now - last) / 1000); last = now; poll(dt); if (!on) return;
  if (phase !== 'done' && phase !== 'help') { acc += dt; while (acc >= 1 / 120) { d.step(1 / 120, Math.max(-1, Math.min(1, key.a - key.d - lx)), Math.max(-1, Math.min(1, key.e - key.q + trg))); acc -= 1 / 120; }
    if (pad) { swingStep(dt, now); if (phase === 'stance' && now > flash) { con = ''; say(practice ? 'Practice. Click right stick to hit.' : DEF); } }
    if (phase === 'down' && now - tImp > T1) { phase = 'stance'; con = ''; say('Missed the ball. No stroke, go again.'); }
    if (phase === 'back') say('Let go near ' + st().pow.toFixed(0) + '%'); else if (phase === 'down') say(touch ? 'Tap on the centre line' : 'Space on the centre line');
    if (st().live && st().diff !== 2 && now - pathT > 110) { pathT = now; A.path({ angle: d.a, spin: d.spin, power: S.CLUBS[st().club].max * (phase === 'down' ? pw : st().pow) / 100, contact: 'Good' }); } }
  paint(now); requestAnimationFrame(tick);
}
function paint(now) {
  const s = st(), hard = s.diff === 2, lv = pad && body ? phase === 'done' ? pw : body.P / S.CLUBS[s.club].max * 100 : phase === 'back' ? level((now - t0) / 1000, s.club) * 100 : phase === 'stance' || phase === 'help' ? 0 : pw, top = 30 + 1.0 * pw; let back = 0;
  if (phase === 'back') back = 30 * Math.min(1, lv / 4) + 1.0 * lv; else if (phase === 'down') { const u = Math.max(0, (now - t0) / (tImp - t0)); back = u < 1 ? top * (1 - u * u) : -(u - 1) * 2 * top; }
  A.draw({ angle: d.a, spin: d.spin * 10, back: Math.max(-110, back), con: phase === 'done' || pad ? con : '', body: pad && body ? bodyPose() : null, hideLine: hard, plan: { angle: s.angle, spin: hard ? null : s.spin } });
  const f = $('swFace'), p = $('swSpin'), sp = d.spin * 10; f.textContent = Math.abs(d.a).toFixed(1) + '°' + (Math.abs(d.a) < .05 ? '' : d.a > 0 ? ' left' : ' right'); f.style.color = window.Panels.side(.5 + d.a / S.CLUBS[s.club].angMax / 2);
  p.textContent = Math.abs(sp).toFixed(1) + (Math.abs(sp) < .05 ? '' : sp > 0 ? ' left' : ' right'); p.style.color = window.Panels.side(.5 + sp / 8);
  $('swPow').textContent = hard && phase !== 'done' ? '?' : lv.toFixed(0) + '%'; $('mPow').firstElementChild.style.left = s.pow + '%'; const mk = $('mPow').lastElementChild; mk.style.left = lv + '%'; mk.hidden = hard && phase !== 'done';
  const k = $('mCon').lastElementChild, v = phase === 'down' ? now - tImp : phase === 'done' ? ms : null; // no contact strip with a controller
   k.hidden = v === null; if (v !== null) k.style.left = Math.max(0, Math.min(100, (v - T0) / (T1 - T0) * 100)) + '%';
  $('btnSw').textContent = phase === 'back' ? 'Let go' : phase === 'down' ? 'Tap!' : phase === 'done' ? con === 'Ground' ? 'Hit ground' : con : 'Hold to swing'; $('btnSw').style.background = phase === 'done' ? window.Panels.CON[con] : ''; $('btnSw').classList.toggle('lit', phase === 'done');
  if (pad && body) dial(now); $('btnOff').disabled = phase === 'done'; $('diff').disabled = $('btnHow').disabled = phase !== 'stance'; lights();
}
/* events carry the time they happened, which is steadier than the time they are handled */
const when = e => { const n = performance.now(); return e.timeStamp > 0 && Math.abs(n - e.timeStamp) < 400 ? e.timeStamp : n; };
function wire() {
  const b = $('btnSw'); let id = null; b.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); b.oncontextmenu = e => e.preventDefault();
  b.onpointerdown = e => { if (e.button) return; e.preventDefault(); id = e.pointerId; b.setPointerCapture(id); press(when(e)); }; b.onpointerup = e => { if (e.pointerId === id) { id = null; release(when(e)); } }; b.onpointercancel = () => { id = null; if (phase === 'back') { phase = 'stance'; say(HOLD); } };
  document.querySelectorAll('[data-hold]').forEach(h => { const set = v => steer(h.dataset.hold, v); h.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); h.oncontextmenu = e => e.preventDefault(); h.onpointerdown = e => { e.preventDefault(); h.setPointerCapture(e.pointerId); set(1); }; h.onpointerup = h.onpointercancel = h.onlostpointercapture = () => set(0); });
  addEventListener('keydown', e => { if (!on || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (phase === 'help') { if (k === 'escape' || k === ' ' || k === 'enter') { if (!e.repeat) help(false); } else return; } else if (k in key) steer(k, true); else if (k === ' ') { if (!e.repeat && !spaceDown) { spaceDown = true; if (pad && phase === 'stance') usePad(false); press(when(e)); } } else if (k === 'escape') { if (phase !== 'done') end(); } else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('keyup', e => { if (!on) return; const k = e.key.toLowerCase(); if (k in key) steer(k, false); else if (k === ' ') { spaceDown = false; release(when(e)); e.preventDefault(); } }, true);
  const lose = () => { if (!on) return; clearKeys(); spaceDown = false; if (phase === 'back' || phase === 'down') { phase = 'stance'; say(HOLD); } }; addEventListener('blur', lose); document.addEventListener('visibilitychange', () => { if (document.hidden) lose(); });
  $('btnHow').onclick = e => { e.target.blur(); help(true); }; $('btnGot').onclick = () => help(false); $('btnOff').onclick = end; $('oLive').onchange = e => { st().live = e.target.checked; e.target.blur(); A.save(); if (!st().live) A.fresh(); };
  $('diff').onchange = e => { const s = st(); s.diff = +e.target.value; e.target.blur(); const a = d.a, p = d.p; d = new S.Drift(s.club, s.diff); d.a = a; d.p = p; if (s.diff === 2) A.fresh(); zones(); A.save(); };
}
window.Play = { init: a => { A = a; wire(); addEventListener('gamepadconnected', watch); watch(); }, get pad() { return pad; }, get body() { return body; }, get practice() { return practice; }, get knee() { return knee; }, get review() { return rev; }, get stick() { return stick; }, begin, end, steer, get on() { return on; }, get phase() { return phase; }, get drift() { return d; }, get impact() { return tImp; }, contactAt, level, downTime, WIN };
})();
