// Ball and body physics: the ball rolls, rises on a shot and falls back,
// bounces off the posts, and is trapped by a player who reaches it.
// Nothing here knows about score or halves; it only moves things.
import {
  BALL_FRICTION,
  BALL_RADIUS,
  BALL_STOP,
  CROSSBAR_Z,
  GOAL_DEPTH,
  GOAL_HALF,
  GRAVITY_Z,
  PITCH,
  PLAYER_RADIUS,
} from './config.js';

export const BOUND_NONE = 0;
export const BOUND_THROW_IN = 1; // over a touchline (top / bottom)
export const BOUND_GOAL_KICK = 2; // over the goal line outside the posts
export const BOUND_GOAL = 3; // over the goal line between the posts, under the bar

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Step the ball one tick: roll, friction, rise and fall. */
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const f = Math.pow(BALL_FRICTION, dt * 60);
    ball.vx *= f;
    ball.vy *= f;
    if (Math.hypot(ball.vx, ball.vy) < BALL_STOP) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= GRAVITY_Z * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
}

/**
 * Where the ball stands against the pitch edges. A ball over the line
 * between the posts and under the bar is a goal; over the bar is a goal kick.
 * Returns BOUND_* and, for a goal, which goal (0 = left, 1 = right).
 */
export function ballBoundary(ball) {
  const cy = PITCH.y + PITCH.h / 2;
  // The whole ball over the line between the posts, under the bar: a goal.
  if (ball.x < PITCH.x || ball.x > PITCH.x + PITCH.w) {
    const goal = ball.x < PITCH.x ? 0 : 1;
    if (Math.abs(ball.y - cy) < GOAL_HALF && ball.z < CROSSBAR_Z) return { kind: BOUND_GOAL, goal };
    return { kind: BOUND_GOAL_KICK, goal };
  }
  if (ball.y < PITCH.y || ball.y > PITCH.y + PITCH.h) return { kind: BOUND_THROW_IN };
  return { kind: BOUND_NONE };
}

/** Bounce the ball off the two posts of the goal it is nearest. */
export function bounceOffPosts(ball) {
  const cy = PITCH.y + PITCH.h / 2;
  const posts = [
    { x: PITCH.x, y: cy - GOAL_HALF },
    { x: PITCH.x, y: cy + GOAL_HALF },
    { x: PITCH.x + PITCH.w, y: cy - GOAL_HALF },
    { x: PITCH.x + PITCH.w, y: cy + GOAL_HALF },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = Math.hypot(dx, dy);
    const min = BALL_RADIUS + 4;
    if (d > 0 && d < min && ball.z < CROSSBAR_Z) {
      const nx = dx / d;
      const ny = dy / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.72;
        ball.vy *= 0.72;
      }
      ball.x = post.x + nx * min;
      ball.y = post.y + ny * min;
      return true;
    }
  }
  return false;
}

/** Keep a player inside the pitch: outfielders stay on the grass, while a
 * goalkeeper may step into his goal mouth to claim a ball. */
export function clampPlayerToPitch(player) {
  const margin = PLAYER_RADIUS;
  const overhang = player.role === 'GK' ? GOAL_DEPTH : 0;
  player.x = clamp(player.x, PITCH.x - overhang + margin, PITCH.x + PITCH.w + overhang - margin);
  player.y = clamp(player.y, PITCH.y + margin, PITCH.y + PITCH.h - margin);
}

/** Push two overlapping players apart so they cannot stand inside each other.
 * A ball carrier is pushed much further than the man challenging him: a
 * defender in front is a wall the carrier must go around, not through. */
export function separatePlayers(players, ownerIdx = null) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 2;
      if (d > 0 && d < min) {
        const push = min - d;
        const nx = dx / d;
        const ny = dy / d;
        const aShare = a.idx === ownerIdx ? 0.85 : b.idx === ownerIdx ? 0.15 : 0.5;
        const bShare = 1 - aShare;
        a.x -= nx * push * aShare;
        a.y -= ny * push * aShare;
        b.x += nx * push * bShare;
        b.y += ny * push * bShare;
      }
    }
  }
}

/**
 * A loose ball near a player is trapped: it sticks to his feet and he owns it.
 * `excludeIdx` (a player who just passed, shot or lost it) cannot trap it yet.
 * Returns the player who trapped it, or null.
 */
export function trapLooseBall(ball, players, controlRadius, excludeIdx = null, excludeTeam = null) {
  if (ball.owner !== null) return null;
  if (Math.hypot(ball.vx, ball.vy) > 520) return null; // too hot to control
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.idx === excludeIdx) continue;
    if (excludeTeam !== null && p.team === excludeTeam) continue;
    const d = Math.hypot(ball.x - p.x, ball.y - p.y);
    if (d < controlRadius && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (!best) return null;
  ball.owner = best.idx;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  return best;
}

/** Glue the owned ball a step ahead of its owner, in his facing direction. */
export function carryBall(ball, owner) {
  ball.x = owner.x + owner.faceX * 16;
  ball.y = owner.y + owner.faceY * 16;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
}
