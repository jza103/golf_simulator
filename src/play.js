/* Swing it yourself. Face, path and drift are the game's own rules (sim.js Drift). Power and contact replace the game's mouse swing with hold, let go, tap. */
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
const lights = () => { document.querySelectorAll('[data-hold]').forEach(b => b.classList.toggle('down', !!key[b.dataset.hold])); document.querySelectorAll('#spinPanel [data-key]').forEach(b => { b.style.opacity = !on || key[b.dataset.key.toLowerCase()] ? '' : .6; }); };
const seen = v => { try { if (v) localStorage.setItem('ngg-howto', '1'); return localStorage.getItem('ngg-howto'); } catch (e) { return '1'; } };
function help(open) { if (open ? phase !== 'stance' : phase !== 'help') return; phase = open ? 'help' : 'stance'; $('swHelp').hidden = !open; clearKeys(); if (!open) seen(true); }
const narrow = () => matchMedia('(max-width:980px)').matches;

function begin() {
  if (on || !A || !A.ready()) return; const s = st(), c = S.CLUBS[s.club]; on = true; phase = 'stance'; con = ''; ms = null; note = ''; clearKeys(); spaceDown = false;
  d = new S.Drift(s.club, s.diff); d.a = s.angle; d.p = c.spinMul && s.diff !== 2 ? -s.spin / 10 / c.spinMul : 0;
  const card = document.querySelector('.game'); scroll = window.scrollY; card.style.minHeight = narrow() ? '' : card.offsetHeight + 'px'; root.classList.add('swinging'); $('swingBox').hidden = false; $('diff').value = s.diff; $('oLive').checked = s.live;
  if (document.activeElement) document.activeElement.blur(); zones(); say(HOLD);
  if (narrow()) A.fit(); else { const r = card.getBoundingClientRect(), need = $('swingBox').getBoundingClientRect().bottom + 12 - innerHeight; if (need > 0) window.scrollBy(0, Math.min(need, r.top - 8)); }
  last = performance.now(); acc = 0; pathT = 0; if (touch && !seen()) help(true); requestAnimationFrame(tick);
}
function end() {
  if (!on) return; on = false; phase = ''; clearKeys(); lights(); $('swHelp').hidden = true; root.classList.remove('swinging'); $('swingBox').hidden = true; document.querySelector('.game').style.minHeight = ''; window.scrollTo(0, scroll); A.fresh(); if (narrow()) A.fit();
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
function strike(e) {
  const s = st(), c = S.CLUBS[s.club], m = c.spinMax * c.spinMul; ms = e; con = contactAt(e, s.diff, s.club, A.lie()); phase = 'done'; const spin = Math.max(-m, Math.min(m, d.spin));
  const a = Math.abs(d.a) < .05 ? 'face square' : 'face ' + Math.abs(d.a).toFixed(1) + '° ' + (d.a > 0 ? 'left' : 'right'), p = Math.abs(spin) < .005 ? '' : ', spin ' + Math.abs(spin * 10).toFixed(1) + (spin > 0 ? ' left' : ' right');
  note = (con === 'Ground' ? 'Hit ground' : con) + ', ' + pw.toFixed(0) + '%, ' + a + p; say(note); clearKeys(); paint(performance.now()); A.hit({ power: c.max * pw / 100, angle: d.a, spin, contact: con }, note);
}
function tick(now) {
  if (!on) return; const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (phase !== 'done' && phase !== 'help') { acc += dt; while (acc >= 1 / 120) { d.step(1 / 120, key.a - key.d, key.e - key.q); acc -= 1 / 120; }
    if (phase === 'down' && now - tImp > T1) { phase = 'stance'; con = ''; say('Missed the ball. No stroke, go again.'); }
    if (phase === 'back') say('Let go near ' + st().pow.toFixed(0) + '%'); else if (phase === 'down') say(touch ? 'Tap on the centre line' : 'Space on the centre line');
    if (st().live && st().diff !== 2 && now - pathT > 110) { pathT = now; A.path({ angle: d.a, spin: d.spin, power: S.CLUBS[st().club].max * (phase === 'down' ? pw : st().pow) / 100, contact: 'Good' }); } }
  paint(now); requestAnimationFrame(tick);
}
function paint(now) {
  const s = st(), hard = s.diff === 2, lv = phase === 'back' ? level((now - t0) / 1000, s.club) * 100 : phase === 'stance' || phase === 'help' ? 0 : pw, top = 30 + 1.0 * pw; let back = 0;
  if (phase === 'back') back = 30 * Math.min(1, lv / 4) + 1.0 * lv; else if (phase === 'down') { const u = Math.max(0, (now - t0) / (tImp - t0)); back = u < 1 ? top * (1 - u * u) : -(u - 1) * 2 * top; }
  A.draw({ angle: d.a, spin: d.spin * 10, back: Math.max(-110, back), con: phase === 'done' ? con : '', hideLine: hard, plan: { angle: s.angle, spin: hard ? null : s.spin } });
  const f = $('swFace'), p = $('swSpin'), sp = d.spin * 10; f.textContent = Math.abs(d.a).toFixed(1) + '°' + (Math.abs(d.a) < .05 ? '' : d.a > 0 ? ' left' : ' right'); f.style.color = window.Panels.side(.5 + d.a / S.CLUBS[s.club].angMax / 2);
  p.textContent = Math.abs(sp).toFixed(1) + (Math.abs(sp) < .05 ? '' : sp > 0 ? ' left' : ' right'); p.style.color = window.Panels.side(.5 + sp / 8);
  $('swPow').textContent = hard && phase !== 'done' ? '?' : lv.toFixed(0) + '%'; $('mPow').firstElementChild.style.left = s.pow + '%'; const mk = $('mPow').lastElementChild; mk.style.left = lv + '%'; mk.hidden = hard && phase !== 'done';
  const k = $('mCon').lastElementChild, v = phase === 'down' ? now - tImp : phase === 'done' ? ms : null; k.hidden = v === null; if (v !== null) k.style.left = Math.max(0, Math.min(100, (v - T0) / (T1 - T0) * 100)) + '%';
  $('btnSw').textContent = phase === 'back' ? 'Let go' : phase === 'down' ? 'Tap!' : phase === 'done' ? con === 'Ground' ? 'Hit ground' : con : 'Hold to swing'; $('btnSw').style.background = phase === 'done' ? window.Panels.CON[con] : ''; $('btnSw').classList.toggle('lit', phase === 'done');
  $('btnOff').disabled = phase === 'done'; $('diff').disabled = $('btnHow').disabled = phase !== 'stance'; lights();
}
/* events carry the time they happened, which is steadier than the time they are handled */
const when = e => { const n = performance.now(); return e.timeStamp > 0 && Math.abs(n - e.timeStamp) < 400 ? e.timeStamp : n; };
function wire() {
  const b = $('btnSw'); let id = null; b.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); b.oncontextmenu = e => e.preventDefault();
  b.onpointerdown = e => { if (e.button) return; e.preventDefault(); id = e.pointerId; b.setPointerCapture(id); press(when(e)); }; b.onpointerup = e => { if (e.pointerId === id) { id = null; release(when(e)); } }; b.onpointercancel = () => { id = null; if (phase === 'back') { phase = 'stance'; say(HOLD); } };
  document.querySelectorAll('[data-hold]').forEach(h => { const set = v => steer(h.dataset.hold, v); h.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); h.oncontextmenu = e => e.preventDefault(); h.onpointerdown = e => { e.preventDefault(); h.setPointerCapture(e.pointerId); set(1); }; h.onpointerup = h.onpointercancel = h.onlostpointercapture = () => set(0); });
  addEventListener('keydown', e => { if (!on || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (phase === 'help') { if (k === 'escape' || k === ' ' || k === 'enter') { if (!e.repeat) help(false); } else return; } else if (k in key) steer(k, true); else if (k === ' ') { if (!e.repeat && !spaceDown) { spaceDown = true; press(when(e)); } } else if (k === 'escape') { if (phase !== 'done') end(); } else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('keyup', e => { if (!on) return; const k = e.key.toLowerCase(); if (k in key) steer(k, false); else if (k === ' ') { spaceDown = false; release(when(e)); e.preventDefault(); } }, true);
  const lose = () => { if (!on) return; clearKeys(); spaceDown = false; if (phase === 'back' || phase === 'down') { phase = 'stance'; say(HOLD); } }; addEventListener('blur', lose); document.addEventListener('visibilitychange', () => { if (document.hidden) lose(); });
  $('btnHow').onclick = e => { e.target.blur(); help(true); }; $('btnGot').onclick = () => help(false); $('btnOff').onclick = end; $('oLive').onchange = e => { st().live = e.target.checked; e.target.blur(); A.save(); if (!st().live) A.fresh(); };
  $('diff').onchange = e => { const s = st(); s.diff = +e.target.value; e.target.blur(); const a = d.a, p = d.p; d = new S.Drift(s.club, s.diff); d.a = a; d.p = p; if (s.diff === 2) A.fresh(); zones(); A.save(); };
}
window.Play = { init: a => { A = a; wire(); }, begin, end, steer, get on() { return on; }, get phase() { return phase; }, get drift() { return d; }, get impact() { return tImp; }, contactAt, level, downTime, WIN };
})();
