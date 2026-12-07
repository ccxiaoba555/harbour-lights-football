// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The match moves between title, kick-off,
// play, goal, half-time and full time; Esc pauses, R starts a rematch.
//
// ?seed=N fixes the match. ?shot=kickoff|attack|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import {
  ACTION_CONFIRM,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_RESTART,
  ACTION_SWITCH,
  createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  PHASE_FULLTIME,
  PHASE_KICKOFF,
  PHASE_PLAY,
  PHASE_TITLE,
  createWorld,
} from './world.js';
import { createRenderer, SCREEN_FULLTIME, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed.text === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function saveBestIfBetter() {
  const margin = world.score[0] - world.score[1];
  if (margin <= 0) return;
  const prev = readBest();
  if (prev && prev.margin >= margin) return;
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify({
      margin,
      text: `Ember Rovers ${world.score[0]}–${world.score[1]} Tide Blues`,
    }));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, { screen: scene.screen, muted: false, best: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** Which screen the match is on right now. */
function screenFor(started, paused) {
  if (!started) return SCREEN_TITLE;
  if (world.phase === PHASE_FULLTIME) return SCREEN_FULLTIME;
  if (paused) return SCREEN_PAUSED;
  return SCREEN_PLAY;
}

function runGame() {
  const input = createInput(canvas);
  let started = false;
  let paused = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    world.startMatch();
    started = true;
    paused = false;
    accumulator = 0;
    announce('Playing. Ember Rovers kick off against Tide Blues.');
  }

  function handleSounds(events) {
    for (const event of events) {
      if (event === 'cheer') audio.cheer();
      else if (event === 'goal') audio.whistle();
      else if (event === 'kick') audio.kick(0.5);
      else if (event === 'pass') audio.pass();
      else if (event === 'tackle') audio.tackle();
      else if (event === 'save') audio.kick(0.35);
      else if (event === 'groan') audio.groan();
      else if (event === 'whistle') audio.whistle();
      else if (event === 'whistleLong') audio.whistle(true);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += frameDt;
    last = now;

    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    const click = input.takeClick();
    const fieldClick = click ? renderer.screenToField(click.x, click.y) : null;
    if (click || actions & ACTION_CONFIRM) audio.unlock();

    const screen = screenFor(started, paused);
    if (screen === SCREEN_TITLE) {
      world.step(frameDt, null);
      if (actions & ACTION_CONFIRM || click) {
        audio.click();
        startMatch();
      }
    } else if (screen === SCREEN_FULLTIME) {
      world.step(frameDt, null);
      if (actions & ACTION_RESTART || actions & ACTION_CONFIRM || click) {
        audio.click();
        startMatch();
      }
    } else {
      if (actions & ACTION_PAUSE) {
        // Pausing works in any live phase — including a goal celebration
        // or half-time — just not on the title or full-time screens.
        paused = !paused;
        announce(paused ? 'Paused.' : 'Playing.');
      }
      if (!paused) {
        const snapshot = {
          move: input.readMove(),
          sprint: input.sprinting(),
          pass: input.takePass(),
          shootHeld: input.shootHeld(),
          shootRelease: input.takeShootRelease(),
          click: fieldClick,
          switch: Boolean(actions & ACTION_SWITCH),
        };
        while (accumulator >= STEP) {
          const events = world.step(STEP, snapshot);
          handleSounds(world.events);
          accumulator -= STEP;
          // One-shot inputs are spent on the first step of the frame.
          snapshot.pass = false;
          snapshot.shootRelease = false;
          snapshot.click = null;
          snapshot.switch = false;
          void events;
        }
      } else {
        accumulator = 0;
      }
      if (world.phase === PHASE_FULLTIME) saveBestIfBetter();
    }

    const nextScreen = screenFor(started, paused);
    canvas.style.cursor = nextScreen === SCREEN_PLAY ? 'crosshair' : 'default';
    renderer.draw(world, {
      screen: nextScreen,
      muted: audio.muted,
      best: readBest()?.text ?? null,
    });
  }

  // Leaving the tab pauses a running match rather than letting it play unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started && world.phase === PHASE_PLAY) {
      paused = true;
      announce('Paused.');
    }
  });

  // Live-test and debugging handle: the state, the world and a way to start.
  window.__soccer = {
    world,
    state: world,
    input,
    start: startMatch,
    screen: () => screenFor(started, paused),
  };

  announce('Harbour Lights Football. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
