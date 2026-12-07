// The screenshot scenes behind ?shot=kickoff|attack|goal|end. Each one plays
// the real rules forward from a fresh world with a fixed seed, so every frame
// is what a real match looks like and the same seed always gives the same frame.
//
//   kickoff — both teams in formation, the ball on the spot, KICK-OFF banner.
//   attack  — 23:14, Rook driving at the Tide box with two blues closing in.
//   goal    — 37:42, the ball in the net, GOAL! banner, crowd up, confetti.
//   end     — full time, Ember Rovers 2–1 Tide Blues, the stats on screen.
import { SCREEN_FULLTIME, SCREEN_PLAY } from './render.js';
import { GOAL_HALF, PITCH } from './config.js';

const NEUTRAL_INPUT = {
  move: { x: 0, y: 0 },
  sprint: false,
  pass: false,
  shootHeld: false,
  shootRelease: false,
  click: null,
  switch: false,
};

function advance(world, seconds) {
  for (let i = 0; i < seconds * 60; i += 1) world.step(1 / 60, NEUTRAL_INPUT);
}

/** Match-clock minutes:seconds shown for a real elapsed time. */
function realFor(min, sec) {
  return ((min * 60 + sec) / 5400) * 180;
}

function placePlayer(world, idx, x, y) {
  const p = world.players[idx];
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  return p;
}

/** Set `world` to the named scene and return the screen to draw over it. */
export function stageShot(name, world) {
  const stage = name === 'attack' || name === 'goal' || name === 'end' ? name : 'kickoff';
  const cy = PITCH.y + PITCH.h / 2;

  if (stage === 'kickoff') {
    world.startMatch();
    advance(world, 0.4);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (stage === 'attack') {
    world.startMatch();
    world.phase = 'play';
    world.banner = null;
    world.matchElapsed = realFor(23, 14);
    world.score = [0, 0];
    // Rook has it on the edge of the box, Fenn in support, Diaz wide.
    const rook = placePlayer(world, 5, 880, 330);
    placePlayer(world, 4, 760, 430);
    placePlayer(world, 3, 700, 210);
    placePlayer(world, 1, 480, 250);
    placePlayer(world, 2, 470, 490);
    placePlayer(world, 0, 150, cy);
    // Two blues closing in, the keeper set, the rest tracking back.
    placePlayer(world, 11, 940, 300);
    placePlayer(world, 10, 900, 400);
    placePlayer(world, 8, 1060, 250);
    placePlayer(world, 9, 1050, 480);
    placePlayer(world, 7, 700, 330);
    placePlayer(world, 6, 1130, cy);
    world.ball.owner = rook.idx;
    world.ball.lastTouch = 0;
    world.ball.x = rook.x + 16;
    world.ball.y = rook.y;
    world.controlled = rook.idx;
    world.ticker = { text: 'Rook drives at the Tide defence…', timer: 4 };
    advance(world, 0.35);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (stage === 'goal') {
    world.startMatch();
    world.phase = 'play';
    world.banner = null;
    world.matchElapsed = realFor(37, 42);
    world.score = [0, 0];
    world.ball.owner = null;
    world.ball.x = PITCH.x + PITCH.w + 8;
    world.ball.y = cy - 20;
    world.ball.vx = 320;
    world.ball.vy = 0;
    world.ball.z = 4;
    world.ball.lastTouch = 0;
    world.lastShooter = 5;
    world.players[5].x = PITCH.x + PITCH.w - 190;
    world.players[5].y = cy - 60;
    world.players[6].x = PITCH.x + PITCH.w - 60;
    world.players[6].y = cy + 40;
    world.scoreGoal(0, null, 'Rook');
    advance(world, 1.1);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  // end: full time, 2–1 to the Embers.
  world.startMatch();
  world.phase = 'play';
  world.banner = null;
  world.score = [2, 1];
  world.stats.shots = [11, 7];
  world.stats.onTarget = [6, 3];
  world.stats.passes = [142, 118];
  world.stats.saves = [2, 4];
  world.stats.possession = [104, 76];
  world.matchElapsed = 179.9;
  advance(world, 0.6);
  return { screen: SCREEN_FULLTIME, best: 0 };
}

export { GOAL_HALF };
