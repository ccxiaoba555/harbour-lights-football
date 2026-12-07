// The brains of the eleven players you do not control: teammates who hold
// a shape and make runs, opponents who press, mark and shoot, and both
// goalkeepers. planMoves answers, for every player, where to run and what
// to do with the ball; world.js applies it (the controlled player is driven
// by input instead).
import {
  AI_PASS_WHEN_PRESSED,
  AI_PRESS_DISTANCE,
  AI_REACTION,
  AI_SHOOT_DISTANCE,
  CONTROL_RADIUS,
  GK_DIVE_SPEED,
  GK_SAVE_RADIUS,
  GK_SHUFFLE_SPEED,
  GOAL_HALF,
  PITCH,
  SPRINT_SPEED,
  TACKLE_RADIUS,
  WALK_SPEED,
} from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function norm(x, y) {
  const d = Math.hypot(x, y);
  return d > 0 ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}

/** The goal a team attacks: its centre, in field coordinates. */
export function attackGoalCenter(state, team) {
  const dir = state.attackDir[team];
  const x = dir > 0 ? PITCH.x + PITCH.w : PITCH.x;
  return { x, y: PITCH.y + PITCH.h / 2 };
}

/** The goal a team defends. */
export function defendGoalCenter(state, team) {
  return attackGoalCenter(state, 1 - team);
}

/**
 * Pick the best teammate to pass to: aligned with the passer's facing,
 * open (no opponent close), and making progress toward the goal.
 */
export function choosePassTarget(state, passer) {
  const goal = attackGoalCenter(state, passer.team);
  const dir = state.attackDir[passer.team];
  // In the attacking half there is no backward pass: a carrier under
  // pressure dribbles or waits for a runner instead of resetting the attack.
  const inAttackHalf = dir > 0
    ? passer.x > PITCH.x + PITCH.w / 2
    : passer.x < PITCH.x + PITCH.w / 2;
  const mates = state.players.filter((p) => p.team === passer.team && p !== passer && p.role !== 'GK');
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const d = Math.hypot(dx, dy);
    if (d < 40) continue;
    if (inAttackHalf && dx * dir < -50) continue;
    const dir2 = norm(dx, dy);
    const align = dir2.x * passer.faceX + dir2.y * passer.faceY;
    let nearestFoe = Infinity;
    for (const foe of state.players) {
      if (foe.team === passer.team) continue;
      nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
    }
    // Closer to the goal they attack is better: a forward pass, not a reset.
    const forward = -dist(mate.x, mate.y, goal.x, goal.y) / 250;
    const openness = clamp(nearestFoe / 160, 0, 1);
    const range = d < 480 ? 1 : 480 / d;
    const score = align * 1.6 + openness * 1.4 + forward + range * 0.4;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Where a player stands when his team holds its shape around the ball. */
function shapeSpot(state, player) {
  const ball = state.ball;
  const dir = state.attackDir[player.team];
  const anchorX = player.anchorX;
  const anchorY = player.anchorY;
  // The whole shape leans toward the ball, and pushes up when attacking.
  const lean = 0.28;
  const x = anchorX + (ball.x - (PITCH.x + PITCH.w / 2)) * lean;
  const y = anchorY + (ball.y - (PITCH.y + PITCH.h / 2)) * lean;
  const forward = player.role === 'FW' ? 60 * dir : player.role === 'MF' ? 26 * dir : 0;
  return { x: clamp(x + forward, PITCH.x + 30, PITCH.x + PITCH.w - 30), y: clamp(y, PITCH.y + 30, PITCH.y + PITCH.h - 30) };
}

/** A goalkeeper's spot: on his line, shading toward the ball — but he stays
 * nearer the middle than the ball is, so a shot to the far post beats him. */
function keeperSpot(state, keeper) {
  const goal = defendGoalCenter(state, keeper.team);
  const dir = state.attackDir[keeper.team];
  const lineX = goal.x + dir * 34; // in front of his own line, on the grass
  const ball = state.ball;
  const t = clamp((ball.y - (PITCH.y + PITCH.h / 2)) / (PITCH.h / 2), -1, 1) * 0.8;
  return { x: lineX, y: (PITCH.y + PITCH.h / 2) + t * 52 };
}

/**
 * Plan every player's move for this tick. Returns an array indexed like
 * state.players: { move: {x, y}, sprint: bool, action: null | {...} }.
 * `controlled` is the index input drives; his plan is ignored.
 */
export function planMoves(state, dt) {
  const ball = state.ball;
  const owner = ball.owner;
  const plans = state.players.map(() => ({ move: { x: 0, y: 0 }, sprint: false, action: null }));
  const carrier = owner !== null ? state.players[owner] : null;
  const carrierTeam = carrier ? carrier.team : -1;

  for (const player of state.players) {
    const plan = plans[player.idx];
    player.aiTimer -= dt;

    // The carrier first: a keeper with the ball distributes, an outfielder
    // dribbles — the role check below must not swallow the carrier.
    if (carrier === player) {
      if (player.role === 'GK') {
        // A keeper with the ball does not dribble: he holds it a beat and
        // plays it out. (Without this he gets shoved back into his own net.)
        if (state.distributeTimer <= 0) state.distributeTimer = 0.9;
        let nearestFoe = Infinity;
        for (const foe of state.players) {
          if (foe.team === player.team) continue;
          nearestFoe = Math.min(nearestFoe, dist(player.x, player.y, foe.x, foe.y));
        }
        if (nearestFoe < 80) state.distributeTimer = Math.min(state.distributeTimer, 0.05);
        plan.move = { x: 0, y: 0 };
        continue;
      }
      planCarrier(state, player, plan);
      continue;
    }

    if (player.role === 'GK') {
      planKeeper(state, player, plan);
      continue;
    }

    if (owner === null) {
      // Loose ball: the intended receiver runs to meet it; otherwise the
      // nearest outfielder of each team chases it.
      if (ball.receiver === player.idx) {
        moveToward(plan, player, ball.x, ball.y, true);
      } else {
        const mates = state.players.filter((p) => p.team === player.team && p.role !== 'GK');
        const nearest = mates.reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
        if (nearest === player) {
          moveToward(plan, player, ball.x, ball.y, true);
        } else {
          const spot = shapeSpot(state, player);
          moveToward(plan, player, spot.x, spot.y, false);
        }
      }
      continue;
    }

    if (carrierTeam === player.team) {
      // Our ball: the forwards and midfielders run ahead of it, so the
      // carrier always has a forward pass — otherwise the ball just
      // ping-pongs sideways between the two nearest men. Defenders hold.
      const dir = state.attackDir[player.team];
      if (player.role === 'FW' || player.role === 'MF') {
        const push = player.role === 'FW' ? 350 : 250;
        const tx = clamp(ball.x + push * dir, PITCH.x + 30, PITCH.x + PITCH.w - 30);
        const ty = clamp(ball.y + (player.idx % 2 === 0 ? -70 : 70), PITCH.y + 30, PITCH.y + PITCH.h - 30);
        // Sprint to the run: a carrier pressed within a beat needs a man
        // already ahead of him, not one still ambling into position.
        moveToward(plan, player, tx, ty, true);
      } else {
        const spot = shapeSpot(state, player);
        moveToward(plan, player, spot.x, spot.y, false);
      }
    } else {
      // Their ball: the two nearest press, the rest fall goal-side.
      const foes = state.players.filter((p) => p.team === player.team && p.role !== 'GK');
      const sorted = [...foes].sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
      const pressing = sorted.slice(0, 2).includes(player);
      if (pressing && dist(player.x, player.y, carrier.x, carrier.y) < AI_PRESS_DISTANCE + 120) {
        // Hunt the ball itself: the two pressers close right onto the carrier
        // until they are near enough to win it.
        moveToward(plan, player, carrier.x, carrier.y, true);
        plan.sprint = dist(player.x, player.y, carrier.x, carrier.y) > TACKLE_RADIUS + 30;
      } else {
        const spot = shapeSpot(state, player);
        const goal = defendGoalCenter(state, player.team);
        const gx = spot.x + (goal.x - spot.x) * 0.25;
        const gy = spot.y + (goal.y - spot.y) * 0.25;
        moveToward(plan, player, gx, gy, false);
      }
    }
  }
  return plans;
}

function moveToward(plan, player, tx, ty, sprint) {
  const d = dist(player.x, player.y, tx, ty);
  if (d < 6) {
    plan.move = { x: 0, y: 0 };
    return;
  }
  const dir = norm(tx - player.x, ty - player.y);
  plan.move = dir;
  plan.sprint = sprint && d > 40;
}

function planKeeper(state, keeper, plan) {
  const ball = state.ball;
  const goal = defendGoalCenter(state, keeper.team);
  const dir = state.attackDir[keeper.team];
  // An opponent carrying the ball at the goal: rush out and smother him
  // before he can walk it over the line.
  if (ball.owner !== null) {
    const carrier = state.players[ball.owner];
    if (carrier.team !== keeper.team) {
      const dGoal = dist(carrier.x, carrier.y, goal.x, goal.y);
      if (dGoal < 230) {
        moveToward(plan, keeper, carrier.x, carrier.y, true);
        plan.action = { type: 'dive' };
        return;
      }
    }
  }
  const towardGoal = dir > 0 ? ball.vx < -260 : ball.vx > 260;
  const nearLine = dir > 0 ? ball.x < PITCH.x + 260 : ball.x > PITCH.x + PITCH.w - 260;
  // A keeper needs a beat to read a shot: he only starts his dive once the
  // ball has been travelling a moment, so a hard shot to the corner beats him.
  const reacted = state.matchElapsed - (ball.shotAt ?? -99) > 0.08;
  if (ball.owner === null && towardGoal && nearLine && ball.z < 40 && reacted) {
    // A shot is coming: dive across to cut off the ball's line.
    const t = clamp(Math.abs(ball.x - goal.x) / Math.max(1, Math.abs(ball.vx)), 0, 0.6);
    const meetY = clamp(ball.y + ball.vy * t, PITCH.y + PITCH.h / 2 - GOAL_HALF - 10, PITCH.y + PITCH.h / 2 + GOAL_HALF + 10);
    const d = dist(keeper.x, keeper.y, goal.x + dir * 10, meetY);
    if (d > 4) {
      const n = norm(goal.x + dir * 10 - keeper.x, meetY - keeper.y);
      plan.move = n;
      plan.sprint = true;
    }
    plan.action = { type: 'dive' };
    void GK_DIVE_SPEED;
    void GK_SAVE_RADIUS;
    return;
  }
  const spot = keeperSpot(state, keeper);
  const d = dist(keeper.x, keeper.y, spot.x, spot.y);
  if (d > 4) {
    plan.move = norm(spot.x - keeper.x, spot.y - keeper.y);
    plan.sprint = false;
  }
  void GK_SHUFFLE_SPEED;
}

function planCarrier(state, player, plan) {
  const ball = state.ball;
  const goal = attackGoalCenter(state, player.team);
  const goalDist = dist(player.x, player.y, goal.x, goal.y);
  // A presser breathing down his neck: pass, unless it is time to shoot.
  let nearestPresser = Infinity;
  for (const foe of state.players) {
    if (foe.team === player.team) continue;
    nearestPresser = Math.min(nearestPresser, dist(player.x, player.y, foe.x, foe.y));
  }
  if (player.aiTimer <= 0) {
    player.aiTimer = AI_REACTION;
    if (goalDist < AI_SHOOT_DISTANCE + 30 && Math.abs(player.y - (PITCH.y + PITCH.h / 2)) < 260) {
      const power = clamp(1 - goalDist / 520, 0.35, 1);
      plan.action = { type: 'shoot', power };
      return;
    }
    if (nearestPresser < AI_PASS_WHEN_PRESSED && state.rng() < 0.6) {
      const target = choosePassTarget(state, player);
      if (target) {
        plan.action = { type: 'pass', target };
        return;
      }
    }
    if (goalDist < 200 && state.rng() < 0.3) {
      plan.action = { type: 'shoot', power: clamp(1 - goalDist / 520, 0.35, 1) };
      return;
    }
  }
  // Dribble: toward the goal, steering around the nearest defender and
  // back toward the middle when pinned near a touchline.
  let tx = goal.x;
  let ty = goal.y + (player.idx % 2 === 0 ? -40 : 40);
  let nearestFoe = null;
  let nearestD = Infinity;
  for (const foe of state.players) {
    if (foe.team === player.team) continue;
    const d = dist(player.x, player.y, foe.x, foe.y);
    if (d < nearestD) {
      nearestD = d;
      nearestFoe = foe;
    }
  }
  if (nearestFoe && nearestD < 90) {
    // Sidestep the defender toward the middle, never toward the touchline.
    const toCenter = (PITCH.y + PITCH.h / 2) - player.y;
    const side = toCenter >= 0 ? 1 : -1;
    tx = player.x + (goal.x - player.x) * 0.5;
    ty = player.y + side * 80;
  }
  const nearEdge = Math.min(player.y - PITCH.y, PITCH.y + PITCH.h - player.y);
  if (nearEdge < 60) ty = (PITCH.y + PITCH.h / 2) + (player.idx % 2 === 0 ? -30 : 30);
  ty = clamp(ty, PITCH.y + 50, PITCH.y + PITCH.h - 50);
  moveToward(plan, player, tx, ty, nearestPresser > 90);
  void ball;
  void WALK_SPEED;
  void SPRINT_SPEED;
  void CONTROL_RADIUS;
}
