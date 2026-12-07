// The match itself: teams, the ball, the clock, and every rule that makes
// it soccer — kick-off, passing, shooting, tackling, throw-ins, goal kicks,
// goals, half-time, full time. Rendering and input live elsewhere; this file
// only decides what happens, one fixed step at a time.
import {
  AI_PRESS_DISTANCE,
  BALL_STOP,
  CONTROL_RADIUS,
  CROSSBAR_Z,
  FIELD_H,
  FIELD_W,
  GK_CATCH_SPEED,
  GK_DIVE_SPEED,
  GK_SAVE_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF,
  HALF_REAL_SECONDS,
  LOW_STAMINA,
  MATCH_CLOCK_SECONDS,
  MATCH_REAL_SECONDS,
  PASS_SPEED,
  PITCH,
  PLAYER_RADIUS,
  SHOT_BASE_SPEED,
  SHOT_CHARGE_SPEED,
  SHOT_CHARGE_TIME,
  SPRINT_DRAIN,
  SPRINT_SPEED,
  SQUADS,
  STAMINA_REGEN,
  STEP,
  TACKLE_COOLDOWN,
  TACKLE_RADIUS,
  TEAMS,
  TIRED_SPEED_FACTOR,
  WALK_SPEED,
} from './config.js';
import { createRng, range } from './random.js';
import { attackGoalCenter, choosePassTarget, defendGoalCenter, planMoves } from './ai.js';
import {
  BOUND_GOAL,
  BOUND_GOAL_KICK,
  BOUND_NONE,
  BOUND_THROW_IN,
  ballBoundary,
  bounceOffPosts,
  carryBall,
  clampPlayerToPitch,
  separatePlayers,
  stepBall,
  trapLooseBall,
} from './physics.js';

export const PHASE_TITLE = 'title';
export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

const KICKOFF_WAIT = 1.1;
const GOAL_WAIT = 2.8;
const HALFTIME_WAIT = 3.2;
const RESTART_FREEZE = 0.9; // seconds opponents must stay off a restart
const SWITCH_COOLDOWN = 0.45;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Formation anchors for a team. Squad `home` fractions are absolute pitch
 * fractions (0 = left goal, 1 = right goal) and are already written mirrored
 * per team — Ember's keeper at 0.10 is the left goal, Tide's at 0.90 the
 * right. They must NOT be flipped by attack direction: flipping puts both
 * teams' keepers on the same end and Tide's defenders deep in Ember's half. */
function anchorsFor(team, attackDir) {
  return SQUADS[team].map((slot) => {
    const fx = slot.home[0];
    return {
      x: PITCH.x + fx * PITCH.w,
      y: PITCH.y + slot.home[1] * PITCH.h,
    };
  });
}

export function createWorld(seed) {
  const rng = createRng(seed);
  const world = {
    seed,
    rng,
    phase: PHASE_TITLE,
    paused: false,
    attackDir: [1, -1],
    half: 1,
    matchElapsed: 0,
    score: [0, 0],
    stats: { shots: [0, 0], onTarget: [0, 0], passes: [0, 0], possession: [0, 0], saves: [0, 0] },
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: 0, lastTouchIdx: null, receiver: null },
    controlled: 5,
    phaseTimer: 0,
    banner: null,
    ticker: null,
    crowd: 0,
    confetti: [],
    kickoffTeam: 0,
    firstKickoffTeam: 0,
    charge: 0,
    charging: false,
    switchTimer: 0,
    restartTimer: 0,
    events: [],
    feed: [],
    titleTime: 0,
    goalScorer: null,
    distributeTimer: 0,
  };

  world.reset = function reset() {
    world.phase = PHASE_TITLE;
    world.half = 1;
    world.matchElapsed = 0;
    world.score = [0, 0];
    world.stats = { shots: [0, 0], onTarget: [0, 0], passes: [0, 0], possession: [0, 0], saves: [0, 0] };
    world.attackDir = [1, -1];
    world.kickoffTeam = 0;
    world.firstKickoffTeam = 0;
    world.crowd = 0;
    world.confetti = [];
    world.feed = [];
    world.banner = null;
    world.ticker = null;
    world.charge = 0;
    world.charging = false;
    world.restartTimer = 0;
    world.distributeTimer = 0;
    world.lastShooter = null;
    world.players = [];
    for (let team = 0; team < 2; team += 1) {
      const anchors = anchorsFor(team, world.attackDir[team]);
      SQUADS[team].forEach((slot, i) => {
        world.players.push({
          idx: world.players.length,
          team,
          role: slot.role,
          num: slot.num,
          name: slot.name,
          x: anchors[i].x,
          y: anchors[i].y,
          vx: 0,
          vy: 0,
          faceX: world.attackDir[team],
          faceY: 0,
          stamina: 100,
          anchorX: anchors[i].x,
          anchorY: anchors[i].y,
          tackleCd: 0,
          aiTimer: range(rng, 0, 0.12),
          sprinting: false,
          diving: false,
        });
      });
    }
    world.ball = {
      x: PITCH.x + PITCH.w / 2,
      y: PITCH.y + PITCH.h / 2,
      vx: 0, vy: 0, z: 0, vz: 0,
      owner: null, lastTouch: 0, lastTouchIdx: null, receiver: null,
      noTrapIdx: null, noTrapUntil: 0, noTrapTeam: null, noTrapTeamUntil: 0,
    };
    world.controlled = 5; // Rook, the home forward
  };

  world.reset();

  /** Place both teams for a kick-off; `team` takes the ball at the centre. */
  world.kickoff = function kickoff(team) {
    world.kickoffTeam = team;
    for (const p of world.players) {
      p.x = p.anchorX;
      p.y = p.anchorY;
      p.vx = 0;
      p.vy = 0;
      p.stamina = Math.min(100, p.stamina + 12);
      p.faceX = world.attackDir[p.team];
      p.faceY = 0;
      p.tackleCd = 0;
    }
    const taker = world.players.find((p) => p.team === team && p.role === 'FW');
    taker.x = PITCH.x + PITCH.w / 2 - world.attackDir[team] * 14;
    taker.y = PITCH.y + PITCH.h / 2;
    const mate = world.players.find((p) => p.team === team && p.role === 'MF');
    mate.x = PITCH.x + PITCH.w / 2 - world.attackDir[team] * 34;
    mate.y = PITCH.y + PITCH.h / 2 + 26;
    world.ball.x = PITCH.x + PITCH.w / 2;
    world.ball.y = PITCH.y + PITCH.h / 2;
    world.ball.vx = 0;
    world.ball.vy = 0;
    world.ball.z = 0;
    world.ball.vz = 0;
    world.ball.owner = taker.idx;
    world.ball.lastTouch = team;
    world.ball.lastTouchIdx = taker.idx;
    world.ball.receiver = null;
    world.ball.noTrapIdx = null;
    world.ball.noTrapUntil = 0;
    world.ball.noTrapTeam = null;
    world.ball.noTrapTeamUntil = 0;
    world.controlled = taker.idx;
    world.charge = 0;
    world.charging = false;
    world.lastShooter = null;
    world.phase = PHASE_KICKOFF;
    world.phaseTimer = KICKOFF_WAIT;
    world.banner = { text: team === 0 ? 'KICK-OFF — EMBER ROVERS' : 'KICK-OFF — TIDE BLUES', sub: '', timer: KICKOFF_WAIT, kind: 'kickoff' };
  };

  world.startMatch = function startMatch() {
    world.reset();
    world.firstKickoffTeam = 0;
    world.kickoff(0);
    world.events.push('whistle');
  };

  /** The match clock as the scoreboard shows it: minutes and seconds. */
  world.clock = function clock() {
    const shown = (world.matchElapsed / MATCH_REAL_SECONDS) * MATCH_CLOCK_SECONDS;
    const total = Math.min(Math.floor(shown), MATCH_CLOCK_SECONDS);
    return { min: Math.floor(total / 60), sec: total % 60, text: `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}` };
  };

  function addFeed(text) {
    world.feed.unshift({ text, clock: world.clock().text });
    if (world.feed.length > 4) world.feed.pop();
    world.ticker = { text, timer: 4 };
  }

  function burstConfetti(x, y, n) {
    const colors = ['#ffd23e', '#e8442e', '#2456d8', '#ffffff', '#37b24d', '#ff8fd1'];
    for (let i = 0; i < n; i += 1) {
      world.confetti.push({
        x, y,
        vx: range(rng, -260, 260),
        vy: range(rng, -420, -60),
        color: colors[Math.floor(rng() * colors.length)],
        life: range(rng, 1.2, 2.2),
        size: range(rng, 4, 8),
        spin: range(rng, -9, 9),
        angle: range(rng, 0, Math.PI * 2),
      });
    }
  }

  function stepConfetti(dt) {
    for (const c of world.confetti) {
      c.vy += 520 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.angle += c.spin * dt;
      c.life -= dt;
    }
    world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < FIELD_H + 20);
  }

  /** Which team attacks a goal: goal 0 is the left one, goal 1 the right. */
  function teamAttackingGoal(goal) {
    return world.attackDir[0] === (goal === 0 ? -1 : 1) ? 0 : 1;
  }

  /** A goal! Banner, crowd, confetti, and the match pauses to celebrate.
   * `team` is the team the goal counts for; `ownGoalName` names the
   * unfortunate player when it went in off his own side, and `scorerName`
   * names the scorer otherwise. */
  world.scoreGoal = function scoreGoal(team, ownGoalName, scorerName) {
    world.score[team] += 1;
    world.goalScorer = scorerName || TEAMS[team].short;
    world.phase = PHASE_GOAL;
    world.phaseTimer = GOAL_WAIT;
    world.banner = {
      text: ownGoalName ? 'OWN GOAL!' : 'GOAL!',
      sub: ownGoalName
        ? `${TEAMS[team].name} benefit — ${ownGoalName} puts it in his own net · ${world.score[0]}–${world.score[1]}`
        : `${TEAMS[team].name} — ${world.goalScorer} scores · ${world.score[0]}–${world.score[1]}`,
      timer: GOAL_WAIT,
      kind: 'goal',
    };
    addFeed(ownGoalName
      ? `OWN GOAL ${TEAMS[team].short} ${world.score[0]}–${world.score[1]} — ${ownGoalName}`
      : `GOAL ${TEAMS[team].short} ${world.score[0]}–${world.score[1]} — ${world.goalScorer}`);
    world.crowd = 1;
    const goal = attackGoalCenter(world, team);
    burstConfetti(goal.x, PITCH.y + PITCH.h / 2, 130);
    world.events.push('cheer', 'goal');
    world.ball.owner = null;
    world.ball.receiver = null;
  };

  function endHalf() {
    world.half = 2;
    world.attackDir = [-world.attackDir[0], -world.attackDir[1]];
    for (const p of world.players) {
      const anchors = anchorsFor(p.team, world.attackDir[p.team]);
      const slot = SQUADS[p.team].findIndex((s) => s.num === p.num && s.role === p.role);
      p.anchorX = anchors[slot].x;
      p.anchorY = anchors[slot].y;
    }
    world.phase = PHASE_HALFTIME;
    world.phaseTimer = HALFTIME_WAIT;
    world.banner = { text: 'HALF-TIME', sub: `${TEAMS[0].name} ${world.score[0]}–${world.score[1]} ${TEAMS[1].name} · ends swapped`, timer: HALFTIME_WAIT, kind: 'halftime' };
    world.events.push('whistle');
    addFeed(`Half-time ${world.score[0]}–${world.score[1]}`);
  }

  function endMatch() {
    world.phase = PHASE_FULLTIME;
    world.phaseTimer = 0;
    const home = world.score[0];
    const away = world.score[1];
    const result = home > away ? `${TEAMS[0].name} win it ${home}–${away}!` : home < away ? `${TEAMS[1].name} win it ${away}–${home}.` : `Honours even at ${home}–${away}.`;
    world.banner = { text: 'FULL TIME', sub: result, timer: 0, kind: 'fulltime' };
    world.events.push('whistleLong');
    addFeed(`Full time ${home}–${away}`);
    if (home > away) {
      world.crowd = 1;
      burstConfetti(PITCH.x + PITCH.w / 2, PITCH.y + 120, 160);
      world.events.push('cheer');
    }
  }

  /** Pass the ball: to a teammate, or toward a clicked spot on the pitch. */
  world.passBall = function passBall(from, target) {
    const ball = world.ball;
    let tx;
    let ty;
    if (target && typeof target.x === 'number' && typeof target.y === 'number' && target.idx === undefined) {
      tx = clamp(target.x, PITCH.x + 10, PITCH.x + PITCH.w - 10);
      ty = clamp(target.y, PITCH.y + 10, PITCH.y + PITCH.h - 10);
      ball.receiver = null;
    } else {
      const mate = target;
      const lead = 0.22;
      tx = mate.x + mate.vx * lead;
      ty = mate.y + mate.vy * lead;
      ball.receiver = mate.idx;
    }
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = Math.min(PASS_SPEED + d * 0.55, 780);
    ball.vx = (dx / d) * speed;
    ball.vy = (dy / d) * speed;
    ball.vz = 0;
    ball.z = 0;
    ball.owner = null;
    ball.lastTouch = from.team;
    ball.lastTouchIdx = from.idx;
    ball.noTrapIdx = from.idx;
    ball.noTrapUntil = world.matchElapsed + 0.35;
    world.stats.passes[from.team] += 1;
    world.events.push('pass');
    world.charge = 0;
    world.charging = false;
  };

  /** Strike at goal: power 0..1, aimed at the far post, rising with power. */
  world.shootBall = function shootBall(player, power) {
    const ball = world.ball;
    const goal = attackGoalCenter(world, player.team);
    const cy = PITCH.y + PITCH.h / 2;
    const dir = world.attackDir[player.team];
    // Aim deep into the net, at the far side — but a shot from point-blank
    // range aims near the middle, or it would fly along the line and clip
    // a post instead of going in. A hard-hit shot is less accurate: some
    // fly wide of the post, as they should.
    const aimX = goal.x + dir * GOAL_DEPTH;
    const spread = clamp(Math.abs(goal.x - ball.x) * 0.12, 10, 52);
    const aimY = cy + (player.y > cy ? -1 : 1) * spread + range(rng, -45, 45) * (0.5 + power);
    const dx = aimX - ball.x;
    const dy = aimY - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = SHOT_BASE_SPEED + SHOT_CHARGE_SPEED * power;
    ball.vx = (dx / d) * speed;
    ball.vy = (dy / d) * speed;
    ball.vz = 40 + 90 * power;
    ball.z = 0.5;
    ball.owner = null;
    ball.lastTouch = player.team;
    ball.lastTouchIdx = player.idx;
    ball.receiver = null;
    ball.noTrapIdx = player.idx;
    ball.noTrapUntil = world.matchElapsed + 0.35;
    ball.shotAt = world.matchElapsed;
    world.lastShooter = player.idx;
    world.stats.shots[player.team] += 1;
    world.events.push('kick');
    world.charge = 0;
    world.charging = false;
  };

  /** A defender wins the ball: it pops loose toward the attacker's goal. */
  function dispossess(defender, carrier) {
    const ball = world.ball;
    const dir = { x: carrier.x - defender.x, y: carrier.y - defender.y };
    const d = Math.hypot(dir.x, dir.y) || 1;
    const spread = range(rng, -0.5, 0.5);
    const nx = dir.x / d;
    const ny = dir.y / d;
    ball.vx = (nx - ny * spread) * 300;
    ball.vy = (ny + nx * spread) * 300;
    ball.vz = 30;
    ball.z = 0.5;
    ball.owner = null;
    ball.lastTouch = defender.team;
    ball.lastTouchIdx = defender.idx;
    ball.receiver = null;
    ball.noTrapIdx = carrier.idx;
    ball.noTrapUntil = world.matchElapsed + 0.35;
    defender.tackleCd = TACKLE_COOLDOWN;
    world.events.push('tackle');
    addFeed(`${defender.name} wins it back!`);
  }

  /** Restart after the ball leaves play: throw-in or goal kick. */
  function restartAfterOut(kind, goal) {
    const ball = world.ball;
    if (kind === BOUND_THROW_IN) {
      const y = ball.y < PITCH.y ? PITCH.y + 6 : PITCH.y + PITCH.h - 6;
      const x = clamp(ball.x, PITCH.x + 20, PITCH.x + PITCH.w - 20);
      const team = 1 - ball.lastTouch;
      ball.x = x;
      ball.y = y;
      ball.vx = 0;
      ball.vy = 0;
      ball.z = 0;
      ball.vz = 0;
      ball.owner = null;
      const receiver = nearestPlayer(team, x, y, 'MF');
      ball.receiver = receiver ? receiver.idx : null;
      ball.noTrapTeam = 1 - team;
      ball.noTrapTeamUntil = world.matchElapsed + RESTART_FREEZE;
      world.restartTimer = RESTART_FREEZE;
      world.banner = { text: 'THROW-IN', sub: `${TEAMS[team].name} to restart`, timer: 0.9, kind: 'restart' };
      addFeed(`Throw-in ${TEAMS[team].short}`);
      world.events.push('whistle');
    } else {
      // Goal kick: the defending keeper takes it.
      const defending = goal === 0 ? 0 : 1;
      const keeper = world.players.find((p) => p.team === defending && p.role === 'GK');
      const goalX = defending === 0 ? PITCH.x : PITCH.x + PITCH.w;
      ball.x = goalX + (defending === 0 ? 70 : -70);
      ball.y = PITCH.y + PITCH.h / 2;
      ball.vx = 0;
      ball.vy = 0;
      ball.z = 0;
      ball.vz = 0;
      ball.owner = keeper.idx;
      ball.lastTouch = defending;
      ball.lastTouchIdx = keeper.idx;
      ball.receiver = null;
      world.distributeTimer = 0.9;
      world.restartTimer = RESTART_FREEZE;
      world.banner = { text: 'GOAL KICK', sub: `${TEAMS[defending].name} restart from the back`, timer: 0.9, kind: 'restart' };
      addFeed(`Goal kick ${TEAMS[defending].short}`);
      world.events.push('whistle');
    }
  }

  function nearestPlayer(team, x, y, role) {
    let best = null;
    let bestD = Infinity;
    for (const p of world.players) {
      if (p.team !== team) continue;
      if (role && p.role !== role) continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Who the player controls: the carrier, else the nearest man to the ball. */
  function updateControlled() {
    if (world.controlled < 0) return; // nobody is controlled: pure AI mode
    world.switchTimer -= STEP;
    const ball = world.ball;
    let want = world.controlled;
    if (ball.owner !== null) {
      const owner = world.players[ball.owner];
      if (owner.team === 0) want = owner.idx;
    }
    if (want === world.controlled && ball.owner !== null && world.players[ball.owner].team !== 0) {
      want = nearestPlayer(0, ball.x, ball.y, null)?.idx ?? world.controlled;
    }
    if (ball.owner === null) {
      const near = nearestPlayer(0, ball.x, ball.y, null);
      if (near && near.role !== 'GK') want = near.idx;
    }
    if (want !== world.controlled && world.switchTimer <= 0) {
      world.controlled = want;
      world.switchTimer = SWITCH_COOLDOWN;
    }
    if (world.players[world.controlled].role === 'GK') {
      const outfield = world.players.filter((p) => p.team === 0 && p.role !== 'GK');
      const near = outfield.reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
      if (near) world.controlled = near.idx;
    }
  }

  function manualSwitch() {
    const ball = world.ball;
    const mates = world.players
      .filter((p) => p.team === 0 && p.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    if (mates.length === 0) return;
    const cur = mates.findIndex((p) => p.idx === world.controlled);
    const next = mates[(cur + 1) % mates.length];
    world.controlled = next.idx;
    world.switchTimer = SWITCH_COOLDOWN;
  }

  function applyMove(player, move, sprint, dt, isCarrier = false) {
    let speed = WALK_SPEED;
    const wantsSprint = sprint && player.stamina > 0;
    if (player.diving) speed = GK_DIVE_SPEED;
    else if (wantsSprint) speed = SPRINT_SPEED;
    if (player.stamina < LOW_STAMINA) speed *= TIRED_SPEED_FACTOR;
    if (isCarrier) speed *= 0.92; // dribbling is a touch slower than running free
    const d = Math.hypot(move.x, move.y);
    if (d > 0.01) {
      const nx = move.x / d;
      const ny = move.y / d;
      player.x += nx * speed * dt;
      player.y += ny * speed * dt;
      player.faceX = nx;
      player.faceY = ny;
      player.vx = nx * speed;
      player.vy = ny * speed;
    } else {
      player.vx = 0;
      player.vy = 0;
    }
    player.sprinting = wantsSprint && d > 0.01;
    if (player.sprinting) player.stamina = Math.max(0, player.stamina - SPRINT_DRAIN * dt);
    else player.stamina = Math.min(100, player.stamina + STAMINA_REGEN * dt);
    if (player.tackleCd > 0) player.tackleCd -= dt;
    clampPlayerToPitch(player);
  }

  /** One fixed step of the match. `input` is the frame's snapshot from main.js. */
  world.step = function step(dt, input) {
    world.events.length = 0;
    stepConfetti(dt);
    world.crowd = Math.max(0, world.crowd - dt * 0.25);
    if (world.banner && world.banner.timer > 0) {
      world.banner.timer -= dt;
      if (world.banner.timer <= 0 && world.banner.kind !== 'fulltime') world.banner = null;
    }
    if (world.ticker) {
      world.ticker.timer -= dt;
      if (world.ticker.timer <= 0) world.ticker = null;
    }

    if (world.phase === PHASE_TITLE) {
      world.titleTime += dt;
      // The title screen idles: players hold their shape, the ball sits centre.
      return;
    }

    if (world.phase === PHASE_KICKOFF) {
      world.phaseTimer -= dt;
      if (world.phaseTimer <= 0) {
        world.phase = PHASE_PLAY;
        world.banner = null;
      }
      return;
    }

    if (world.phase === PHASE_GOAL) {
      world.phaseTimer -= dt;
      if (world.phaseTimer <= 0) {
        if (world.matchElapsed >= MATCH_REAL_SECONDS) endMatch();
        else if (world.half === 1 && world.matchElapsed >= HALF_REAL_SECONDS) endHalf();
        else world.kickoff(1 - world.kickoffTeam);
      }
      return;
    }

    if (world.phase === PHASE_HALFTIME) {
      world.phaseTimer -= dt;
      if (world.phaseTimer <= 0) world.kickoff(1 - world.firstKickoffTeam);
      return;
    }

    if (world.phase === PHASE_FULLTIME) return;

    // ---- PHASE_PLAY ----
    if (world.restartTimer > 0) world.restartTimer -= dt;
    world.matchElapsed += dt;
    const ball = world.ball;
    const carrier = ball.owner !== null ? world.players[ball.owner] : null;
    if (carrier) world.stats.possession[carrier.team] += dt;

    // Half-time and full-time arrive on the clock.
    if (world.half === 1 && world.matchElapsed >= HALF_REAL_SECONDS) {
      endHalf();
      return;
    }
    if (world.matchElapsed >= MATCH_REAL_SECONDS) {
      endMatch();
      return;
    }

    const plans = planMoves(world, dt);

    // The controlled player answers input; everyone else answers their plan.
    for (const player of world.players) {
      const isCarrier = ball.owner === player.idx;
      if (player.idx === world.controlled) {
        const move = input ? input.move : { x: 0, y: 0 };
        applyMove(player, move, input ? input.sprint : false, dt, isCarrier);
        player.diving = false;
      } else {
        const plan = plans[player.idx];
        player.diving = plan.action && plan.action.type === 'dive';
        applyMove(player, plan.move, plan.sprint, dt, isCarrier);
      }
    }
    separatePlayers(world.players, ball.owner);
    for (const p of world.players) clampPlayerToPitch(p);

    // AI carriers pass and shoot on their plan.
    for (const player of world.players) {
      if (player.idx === world.controlled) continue;
      const plan = plans[player.idx];
      if (!plan.action) continue;
      if (ball.owner !== player.idx) continue;
      if (plan.action.type === 'pass') world.passBall(player, plan.action.target);
      else if (plan.action.type === 'shoot') world.shootBall(player, plan.action.power);
    }

    // The controlled player's actions (skipped when no one is controlled,
    // e.g. a pure AI-vs-AI run).
    const me = world.players[world.controlled];
    if (input && me) {
      if (input.switch) manualSwitch();
      if (ball.owner === me.idx) {
        if (input.shootHeld) {
          world.charging = true;
          world.charge = Math.min(1, world.charge + dt / SHOT_CHARGE_TIME);
        } else if (input.shootRelease) {
          world.shootBall(me, Math.max(0.25, world.charge));
        }
        if (input.pass) {
          const target = choosePassTarget(world, me);
          if (target) world.passBall(me, target);
        }
        if (input.click) {
          world.passBall(me, input.click);
        }
      } else if (input.click) {
        // Clicking without the ball: send the nearest man toward the spot.
        const near = nearestPlayer(0, ball.x, ball.y, null);
        if (near) world.controlled = near.idx;
      }
    }

    // The goalkeeper's distribution after a catch.
    if (world.distributeTimer > 0) {
      world.distributeTimer -= dt;
      if (world.distributeTimer <= 0 && ball.owner !== null) {
        const keeper = world.players[ball.owner];
        if (keeper.role === 'GK') {
          const target = nearestPlayer(keeper.team, keeper.x + world.attackDir[keeper.team] * 300, keeper.y, 'DF')
            || nearestPlayer(keeper.team, keeper.x, keeper.y, 'MF');
          if (target) world.passBall(keeper, target);
        }
      }
    }

    // The ball: carried, or loose and live.
    if (ball.owner !== null) {
      carryBall(ball, world.players[ball.owner]);
      // Carried over the line between the posts: a goal, no shot needed —
      // the ball is over the line, so it counts the moment it crosses.
      const carriedEdge = ballBoundary(ball);
      if (carriedEdge.kind === BOUND_GOAL) {
        const scoring = teamAttackingGoal(carriedEdge.goal);
        const ownName = ball.lastTouch !== scoring
          ? (world.players[ball.lastTouchIdx] || {}).name || null
          : null;
        world.stats.onTarget[ball.lastTouch] += 1;
        world.scoreGoal(scoring, ownName, (world.players[ball.owner] || {}).name || TEAMS[scoring].short);
        return;
      }
      // Tackles: a defender tight on the carrier can win it — standing in a
      // crowd loses the ball, so a carrier has to keep moving or pass. A
      // challenge made head-on, between the carrier and his goal, is far
      // stronger than a chase from behind.
      const holder = world.players[ball.owner];
      const goal = attackGoalCenter(world, holder.team);
      for (const foe of world.players) {
        if (foe.team === holder.team || foe.tackleCd > 0) continue;
        const d = dist(foe.x, foe.y, holder.x, holder.y);
        if (d >= TACKLE_RADIUS) continue;
        const toGoal = { x: goal.x - holder.x, y: goal.y - holder.y };
        const gl = Math.hypot(toGoal.x, toGoal.y) || 1;
        const toFoe = { x: foe.x - holder.x, y: foe.y - holder.y };
        const fl = Math.hypot(toFoe.x, toFoe.y) || 1;
        const headOn = (toGoal.x * toFoe.x + toGoal.y * toFoe.y) / (gl * fl) > 0.5;
        if (rng() < (headOn ? 0.06 : 0.016)) {
          dispossess(foe, holder);
          break;
        }
      }
    } else {
      stepBall(ball, dt);
      bounceOffPosts(ball);
      // A goalkeeper's save: close, low, and coming at his goal.
      for (const keeper of world.players.filter((p) => p.role === 'GK')) {
        const goal = defendGoalCenter(world, keeper.team);
        const comingIn = keeper.team === 0 ? ball.vx < -120 : ball.vx > 120;
        const nearGoal = keeper.team === 0 ? ball.x < PITCH.x + 150 : ball.x > PITCH.x + PITCH.w - 150;
        const d = dist(ball.x, ball.y, keeper.x, keeper.y);
        // The keeper must be between the ball and his goal: a shot struck
        // from inside his position, already past him, cannot be saved.
        const keeperBetween = dist(ball.x, ball.y, goal.x, goal.y)
          > dist(keeper.x, keeper.y, goal.x, goal.y) - 10;
        if (comingIn && nearGoal && d < GK_SAVE_RADIUS && ball.z < CROSSBAR_Z && keeper.tackleCd <= 0 && keeperBetween) {
          keeper.tackleCd = 0.8;
          const speed = Math.hypot(ball.vx, ball.vy);
          if (speed < GK_CATCH_SPEED) {
            ball.owner = keeper.idx;
            ball.vx = 0;
            ball.vy = 0;
            ball.vz = 0;
            ball.z = 0;
            world.distributeTimer = 0.9;
            world.stats.saves[keeper.team] += 1;
            world.events.push('save');
            addFeed(`${keeper.name} gathers it safely.`);
          } else {
            ball.vx = -ball.vx * 0.42 + (keeper.team === 0 ? 90 : -90);
            ball.vy = ball.vy * 0.5 + range(rng, -140, 140);
            ball.vz = 120;
            ball.z = Math.max(ball.z, 2);
            ball.lastTouch = keeper.team;
            ball.lastTouchIdx = keeper.idx;
            ball.noTrapIdx = keeper.idx;
            ball.noTrapUntil = world.matchElapsed + 0.5;
            world.stats.saves[keeper.team] += 1;
            world.stats.onTarget[1 - keeper.team] += 1;
            world.events.push('save');
            addFeed(`${keeper.name} parries it away!`);
            if (keeper.team === 0) world.events.push('groan');
          }
          break;
        }
      }
      // A loose ball is trapped by the first player who reaches it.
      if (ball.owner === null) {
        const excludeIdx = world.matchElapsed < ball.noTrapUntil ? ball.noTrapIdx : null;
        const excludeTeam = world.matchElapsed < ball.noTrapTeamUntil ? ball.noTrapTeam : null;
        const trapped = trapLooseBall(ball, world.players, CONTROL_RADIUS, excludeIdx, excludeTeam);
        if (trapped) {
          ball.lastTouch = trapped.team;
          ball.lastTouchIdx = trapped.idx;
          world.events.push('kick');
          if (ball.receiver === trapped.idx) ball.receiver = null;
        }
      }
    }

    // Out of play?
    if (ball.owner === null) {
      const edge = ballBoundary(ball);
      if (edge.kind === BOUND_GOAL) {
        const scoring = teamAttackingGoal(edge.goal);
        const ownName = ball.lastTouch !== scoring
          ? (world.players[ball.lastTouchIdx] || {}).name || null
          : null;
        const scorer = world.lastShooter !== null && world.lastShooter !== undefined
          ? world.players[world.lastShooter].name
          : TEAMS[scoring].short;
        world.stats.onTarget[ball.lastTouch] += 1;
        world.scoreGoal(scoring, ownName, scorer);
        return;
      }
      if (edge.kind === BOUND_THROW_IN || edge.kind === BOUND_GOAL_KICK) {
        if (edge.kind === BOUND_GOAL_KICK) {
          const speed = Math.hypot(ball.vx, ball.vy);
          if (speed > 700) world.events.push('groan');
        }
        restartAfterOut(edge.kind, edge.goal);
        return;
      }
    }

    // The ball may not rest in the goal mouth after a save: push it back out.
    if (ball.owner === null && (ball.x < PITCH.x - 4 || ball.x > PITCH.x + PITCH.w + 4)) {
      ball.x = clamp(ball.x, PITCH.x, PITCH.x + PITCH.w);
      ball.vx = -ball.vx * 0.5;
    }

    updateControlled();
    if (ball.owner === null && ball.receiver !== null) {
      const receiver = world.players[ball.receiver];
      if (receiver && receiver.team === 0 && receiver.role !== 'GK') world.controlled = receiver.idx;
    }
  };

  return world;
}
