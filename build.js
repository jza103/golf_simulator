// node build.js  ->  joins src/ and data/ into the single-file page
const fs = require('fs'), p = require('path'), r = f => fs.readFileSync(p.join(__dirname, f), 'utf8');
const parts = { META: r('data/course.json'), BIN: fs.readFileSync(p.join(__dirname, 'data/course.bin')).toString('base64'), SIM: r('src/sim.js'), REAL: r('src/real.js'), STICK: r('src/stick.js'), PANELS: r('src/panels.js'), PLAY: r('src/play.js'), APP: r('src/app.js'), DOC: r('src/doc.js') };
let h = r('src/template.html'); for (const k in parts) h = h.replace('/*' + k + '*/', () => parts[k]);
for (const out of ['index.html', 'Normal Golf Simulator.html']) fs.writeFileSync(p.join(__dirname, out), h); console.log('built', (h.length / 1e6).toFixed(2), 'MB');
