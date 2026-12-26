# Normal Golf Game shot simulator

An unofficial shot simulator and mechanics write-up for *Normal Golf Game*. It is one self-contained web page, `index.html`, that works on a computer or a phone and needs no server.

- Top-down map of all 9 holes with the game's terrain, surfaces, trees and water
- Swing it yourself, with the game's own face and path drift, on keyboard or touch
- Swing with a controller, using the game's stick physics and default buttons
- Live flight path as you change aim, club, power, face angle, spin, launch angle, contact, lie and wind
- "Find my best shot" for any lie, and a table of what each mishit would do
- Full round with stroke tracking
- A "How it works" tab: swing drift, launch, flight, wind compared with real life, bouncing and rolling

## Use it

Hosted page, for phone or computer: <https://jza103.github.io/golf_simulator/>. You can also download `index.html` and open it in a browser.

## Build it

Edit the files in `src/`, then run `node build.js`. It joins `src/` and `data/` into `index.html`. There are no dependencies.

| File | What it does |
|---|---|
| `src/sim.js` | Course, ball physics and swing drift |
| `src/real.js` | Real golf ball model used for the wind comparison |
| `src/stick.js` | The controller swing: hands, club and contact |
| `src/panels.js` | The swing panels |
| `src/play.js` | The playable swing: drift, power and contact timing |
| `src/app.js` | Map, controls, round tracking |
| `src/doc.js` | Charts and the drift trainer |
| `src/template.html` | Page layout, styles and the write-up |
| `data/` | Packed terrain, trees and surfaces |

## Accuracy

The rules were read from the game's code and the physics was checked against PhysX, but it has not been checked against shots played in the game. The "How far to trust this" section of the page has the details.

This is a fan project and is not connected to the game's developer. The course data in `data/` comes from the game and belongs to its owner.
