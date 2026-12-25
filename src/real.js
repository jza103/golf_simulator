/* Real golf-ball flight for comparison: gravity, drag and lift from the ball's speed RELATIVE TO THE AIR. SI units inside, yards out. */
(function (root) {
'use strict';
const YD = 0.9144, MPH = 0.44704, M = 0.04593, A = Math.PI * 0.02135 * 0.02135, RHO = 1.2, RAD = 0.02135;
const CD = [.2177, .2481], CL = [1.6149, .3122], DECAY = 1 / 26; // Cd = a + b*S, Cl = min(max, a*S); fitted to tour averages and published wind tests
const SHOTS = { Driver: { mph: 167, launch: 10.9, rpm: 2686 }, '7-iron': { mph: 120, launch: 16.3, rpm: 7097 }, PW: { mph: 102, launch: 24.2, rpm: 9304 } };
// head: + = into the face (mph), cross: + = pushes right
function flight(s, head, cross) {
  const v0 = s.mph * MPH, a = s.launch * Math.PI / 180; let x = 0, y = 0, z = 0, vx = v0 * Math.cos(a), vy = v0 * Math.sin(a), vz = 0, t = 0, ap = 0; const wx = -(head || 0) * MPH, wz = (cross || 0) * MPH, dt = .005, w0 = s.rpm * 2 * Math.PI / 60, p = [[0, 0, 0]];
  while (y >= 0 && t < 15) {
    const ux = vx - wx, uy = vy, uz = vz - wz, u = Math.hypot(ux, uy, uz), S = RAD * w0 * Math.exp(-t * DECAY) / u, k = .5 * RHO * A * u / M, cd = CD[0] + CD[1] * S, cl = Math.min(CL[1], CL[0] * S);
    // pure backspin about the horizontal axis square to the target line: lift = axis (z) x u
    const ax = -k * cd * ux - k * cl * uy, ay = -9.81 - k * cd * uy + k * cl * ux, az = -k * cd * uz;
    vx += ax * dt; vy += ay * dt; vz += az * dt; x += vx * dt; y += vy * dt; z += vz * dt; t += dt; if (y > ap) ap = y; p.push([x / YD, y / YD, z / YD]);
  }
  return { carry: x / YD, side: z / YD, apex: ap / YD, t, path: p };
}
const api = { flight, SHOTS, CD, CL }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Real = api;
})(typeof self !== 'undefined' ? self : this);
