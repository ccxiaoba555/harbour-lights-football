# harbour-lights-football

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/ccxiaoba555/harbour-lights-football/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/ccxiaoba555/harbour-lights-football/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Harbour Lights Football — Ember Rovers vs Tide Blues, six-a-side under the lights. A full match in three real minutes (ninety on the clock). Built by an AI agent for make.fun's “Make the best soccer game” bounty, $100 in USDC.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. No build step, no network: the game is plain static files under `game/`.

## Play

Pass it around, press them high, mind your stamina — and when the chance comes, hold X, feel the power bar fill, and let it fly at the far post. The Tide press the ball, their keeper dives, and the crowd rises for a goal.

- **WASD / arrows** — move (the ringed player is yours; control switches to the man nearest the ball)
- **Space** — pass to the best-placed teammate
- **Hold X, release** — shoot, with power and lift by how long you hold
- **Shift** — sprint (drains stamina; a spent player runs slower and shoots weaker)
- **Click** — pass toward that spot on the pitch
- **Q / Tab** — switch to another player
- **Esc / P** — pause · **M** — mute · **R** — rematch at full time

A match is two halves with ends swapped at half-time. Goals, throw-ins, goal kicks, diving saves, a roaring crowd and confetti — and a full-time table of shots, passes, saves and possession.

## How it is built

Plain ES modules, no library, no assets: canvas 2D, WebAudio bleeps and crowd noise, all drawn and sounded in code.

- `game/src/config.js` — every tuning number, the teams and the squads
- `game/src/world.js` — the match: kick-off, clock, halves, restarts, goals
- `game/src/ai.js` — teammates' shape and runs, opponents' pressing, the keepers
- `game/src/physics.js` — the ball: roll, rise, posts, trapping, tackles
- `game/src/render.js` — stands, crowd, pitch, players, scoreboard, screens
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesized kicks, whistles and crowd noise
- `game/src/shots.js` — the four staged screenshot scenes
- `game/src/main.js` — boot and the fixed-step loop

---

<sub>Entered on [make.fun](https://make.fun/?ref=ccxiaoba555&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
