// Everything the eye sees: the stands and crowd, the striped pitch, the
// goals, the players and the ball, the scoreboard and clock, and the title,
// goal and full-time screens. Pure drawing: no rules, no input.
import {
  FIELD_H,
  FIELD_W,
  GOAL_DEPTH,
  GOAL_HALF,
  LOW_STAMINA,
  PITCH,
  PLAYER_RADIUS,
  TEAMS,
} from './config.js';
import { createRng } from './random.js';
import {
  PHASE_FULLTIME,
  PHASE_GOAL,
  PHASE_HALFTIME,
  PHASE_KICKOFF,
  PHASE_PLAY,
  PHASE_TITLE,
} from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FULLTIME = 'fulltime';

const CROWD_COLORS = ['#f8f9fa', '#ffd23e', '#ff8fd1', '#74c0fc', '#ffa94d', '#b2f2bb', '#e599f7'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowdRng = createRng(20261207);
  const crowd = [];
  // The canvas bitmap must match the window (times device pixel ratio) and
  // the scene is letterboxed into it: without this the canvas stays at its
  // 300x150 default and only the top-left corner of the pitch is visible.
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    scale = Math.min(w / FIELD_W, h / FIELD_H) * dpr;
    offsetX = (canvas.width - FIELD_W * scale) / 2;
    offsetY = (canvas.height - FIELD_H * scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);
  // Stands ring the pitch: dense rows of dots above, below and to the sides.
  for (let y = 14; y < 88; y += 11) {
    for (let x = 14; x < FIELD_W - 10; x += 11) crowd.push({ x, y, c: CROWD_COLORS[Math.floor(crowdRng() * CROWD_COLORS.length)], p: crowdRng() * Math.PI * 2 });
  }
  for (let y = 636; y < 712; y += 11) {
    for (let x = 14; x < FIELD_W - 10; x += 11) crowd.push({ x, y, c: CROWD_COLORS[Math.floor(crowdRng() * CROWD_COLORS.length)], p: crowdRng() * Math.PI * 2 });
  }
  for (let y = 100; y < 624; y += 11) {
    for (let x = 14; x < 88; x += 11) crowd.push({ x, y, c: CROWD_COLORS[Math.floor(crowdRng() * CROWD_COLORS.length)], p: crowdRng() * Math.PI * 2 });
    for (let x = 1196; x < 1270; x += 11) crowd.push({ x, y, c: CROWD_COLORS[Math.floor(crowdRng() * CROWD_COLORS.length)], p: crowdRng() * Math.PI * 2 });
  }

  function screenToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return { x: (px - offsetX) / scale, y: (py - offsetY) / scale };
  }

  function drawStands(t, excitement) {
    ctx.fillStyle = '#1b2b4a';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    // Ad boards between the stands and the grass.
    ctx.fillStyle = '#12203a';
    ctx.fillRect(0, 88, FIELD_W, 8);
    ctx.fillRect(0, 624, FIELD_W, 8);
    ctx.fillRect(88, 96, 8, 528);
    ctx.fillRect(1184, 96, 8, 528);
    for (const fan of crowd) {
      const bounce = excitement > 0.05 ? Math.abs(Math.sin(t * 9 + fan.p)) * excitement * 7 : 0;
      ctx.fillStyle = fan.c;
      ctx.beginPath();
      ctx.arc(fan.x, fan.y - bounce, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // (The board slogan lives on the title screen; the live ticker sits
    // under the scoreboard at y 86, so nothing is painted here.)
  }

  function drawPitch() {
    const { x, y, w, h } = PITCH;
    // Mowing stripes.
    for (let i = 0; i < 11; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#3aa655' : '#34984c';
      ctx.fillRect(x + (w / 11) * i, y, w / 11 + 1, h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    // Halfway line, centre circle and spot.
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w / 2, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, goal areas and penalty spots, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + w;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(side === 0 ? x : x + w - 158, y + h / 2 - 158, 158, 316);
      ctx.strokeRect(side === 0 ? x : x + w - 64, y + h / 2 - 108, 64, 216);
      ctx.beginPath();
      ctx.arc(gx + dir * 108, y + h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx + dir * 158, y + h / 2, 62, side === 0 ? -Math.PI / 3.2 : Math.PI - Math.PI / 3.2, side === 0 ? Math.PI / 3.2 : Math.PI + Math.PI / 3.2);
      ctx.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [x, y, 0], [x + w, y, Math.PI / 2], [x, y + h, -Math.PI / 2], [x + w, y + h, Math.PI],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 14, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }

  function drawGoals() {
    const cy = PITCH.y + PITCH.h / 2;
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? -1 : 1;
      // Net: a pale box behind the line with a crosshatch.
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(Math.min(gx, gx + dir * GOAL_DEPTH), cy - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx + dir * ((GOAL_DEPTH / 6) * i), cy - GOAL_HALF);
        ctx.lineTo(gx + dir * ((GOAL_DEPTH / 6) * i), cy + GOAL_HALF);
        ctx.stroke();
      }
      for (let i = 1; i < 8; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx, cy - GOAL_HALF + ((GOAL_HALF * 2) / 8) * i);
        ctx.lineTo(gx + dir * GOAL_DEPTH, cy - GOAL_HALF + ((GOAL_HALF * 2) / 8) * i);
        ctx.stroke();
      }
      // Posts and crossbar, thick white.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(gx, cy - GOAL_HALF);
      ctx.lineTo(gx, cy + GOAL_HALF);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx, cy - GOAL_HALF, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx, cy + GOAL_HALF, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(p, isControlled, isCarrier, t) {
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + PLAYER_RADIUS - 2, PLAYER_RADIUS, PLAYER_RADIUS * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a bright ring and a marker above.
    if (isControlled) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS + 5, 0, Math.PI * 2);
      ctx.stroke();
      const bob = Math.sin(t * 5) * 2;
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER_RADIUS - 14 + bob);
      ctx.lineTo(p.x - 7, p.y - PLAYER_RADIUS - 24 + bob);
      ctx.lineTo(p.x + 7, p.y - PLAYER_RADIUS - 24 + bob);
      ctx.closePath();
      ctx.fill();
    }
    // Body: shirt circle, darker trim, white number.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.shirtDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Facing tick: where he is looking.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.faceX * (PLAYER_RADIUS - 2), p.y + p.faceY * (PLAYER_RADIUS - 2));
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    // Name over the carrier and the controlled man, so the game reads.
    if (isCarrier || isControlled) {
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(p.name, p.x + 1, p.y - PLAYER_RADIUS - 29);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(p.name, p.x, p.y - PLAYER_RADIUS - 30);
    }
    // Stamina: a thin bar under the controlled man, and under anyone spent.
    if (isControlled || p.stamina < LOW_STAMINA) {
      const w = 30;
      const frac = p.stamina / 100;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER_RADIUS + 5, w, 4);
      ctx.fillStyle = frac > 0.5 ? '#69db7c' : frac > 0.25 ? '#ffd23e' : '#fa5252';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER_RADIUS + 5, w * frac, 4);
    }
    // Goalkeepers wear a yellow shirt instead of the team colour.
    if (p.role === 'GK') {
      ctx.fillStyle = '#fcc419';
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a67c00';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#212529';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(String(p.num), p.x, p.y + 0.5);
    }
  }

  function drawBall(ball) {
    const lift = ball.z;
    const scale = 1 + lift / 160;
    // Ground shadow: it stays where the ball would land.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 6, 9 * (1 - Math.min(lift, 60) / 160), 4, 0, 0, Math.PI * 2);
    ctx.fill();
    const bx = ball.x;
    const by = ball.y - lift;
    ctx.fillStyle = '#f8f9fa';
    ctx.beginPath();
    ctx.arc(bx, by, 8 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#212529';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Patches, so the ball reads at speed.
    ctx.fillStyle = '#212529';
    ctx.beginPath();
    ctx.arc(bx, by, 2.4 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx - 4.4 * scale, by + 2.6 * scale, 1.7 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx + 4.4 * scale, by + 2.6 * scale, 1.7 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by - 5 * scale, 1.7 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawConfetti(confetti) {
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
  }

  function drawScoreboard(state) {
    const clock = state.clock();
    const w = 560;
    const x = (FIELD_W - w) / 2;
    const y = 10;
    ctx.fillStyle = 'rgba(10,18,36,0.88)';
    roundRect(ctx, x, y, w, 56, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, 56, 10);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home name (left), score (centre), away name (right).
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText('EMBER ROVERS', x + 178, y + 21);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillText('TIDE BLUES', x + w - 178, y + 21);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, x + w / 2, y + 22);
    // Clock and half, under the score.
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23e';
    const half = state.phase === PHASE_FULLTIME ? 'FULL TIME' : state.half === 1 ? '1ST HALF' : '2ND HALF';
    ctx.fillText(`${clock.text}   ·   ${half}`, x + w / 2, y + 46);
    // Live ticker under the board.
    if (state.ticker) {
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(state.ticker.text, x + w / 2, y + 76);
    }
  }

  function drawCharge(state) {
    if (!state.charging || state.charge <= 0) return;
    const me = state.players[state.controlled];
    const w = 46;
    const frac = state.charge;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(me.x - w / 2, me.y - PLAYER_RADIUS - 44, w, 7);
    ctx.fillStyle = frac > 0.66 ? '#fa5252' : frac > 0.33 ? '#ffd23e' : '#69db7c';
    ctx.fillRect(me.x - w / 2, me.y - PLAYER_RADIUS - 44, w * frac, 7);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(me.x - w / 2, me.y - PLAYER_RADIUS - 44, w, 7);
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('POWER', me.x, me.y - PLAYER_RADIUS - 50);
  }

  function drawBanner(state) {
    const b = state.banner;
    if (!b) return;
    const w = 620;
    const h = 118;
    const x = (FIELD_W - w) / 2;
    const y = 250;
    ctx.fillStyle = b.kind === 'goal' ? 'rgba(20,60,20,0.88)' : 'rgba(10,18,36,0.88)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = b.kind === 'goal' ? '#ffd23e' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2.5;
    roundRect(ctx, x, y, w, h, 14);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = b.kind === 'goal' ? '#ffd23e' : '#ffffff';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText(b.text, FIELD_W / 2, y + 44);
    if (b.sub) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(b.sub, FIELD_W / 2, y + 88);
    }
  }

  function drawHints() {
    // A dark strip so the hints read over the crowd below the pitch.
    ctx.fillStyle = 'rgba(10,18,36,0.82)';
    ctx.fillRect(0, FIELD_H - 26, FIELD_W, 26);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('WASD / arrows move   ·   Space pass   ·   Hold X, release to shoot   ·   Shift sprint   ·   Click to pass there   ·   Q switch   ·   Esc pause   ·   M mute', FIELD_W / 2, FIELD_H - 10);
  }

  function drawFeed(state) {
    if (state.feed.length === 0) return;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '12px system-ui, sans-serif';
    state.feed.forEach((item, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.75 - i * 0.18})`;
      ctx.fillText(`${item.clock}  ${item.text}`, 16, 120 + i * 17);
    });
  }

  function drawTitle(state, best) {
    // Dim the pitch behind the title, then the big card.
    ctx.fillStyle = 'rgba(6,12,26,0.72)';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('HARBOUR LIGHTS  ·  EST. 1962  ·  FIVE-A-SIDE UNDER THE LIGHTS', FIELD_W / 2, 148);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 76px system-ui, sans-serif';
    ctx.fillText('HARBOUR LIGHTS', FIELD_W / 2, 218);
    ctx.font = 'bold 76px system-ui, sans-serif';
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText('FOOTBALL', FIELD_W / 2, 296);
    ctx.fillStyle = '#e9ecef';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText('Ember Rovers  vs  Tide Blues  —  a full match in three minutes', FIELD_W / 2, 352);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#ced4da';
    ctx.fillText('Pass it around, press them high, mind your stamina — and when the chance comes,', FIELD_W / 2, 396);
    ctx.fillText('hold X, feel the power bar fill, and let it fly at the far post.', FIELD_W / 2, 420);
    const pulse = 0.65 + Math.sin(state.titleTime * 4) * 0.35;
    ctx.fillStyle = `rgba(255,210,62,${pulse})`;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to kick off', FIELD_W / 2, 478);
    ctx.fillStyle = '#adb5bd';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('WASD / arrows move  ·  Space pass  ·  Hold X shoot  ·  Shift sprint  ·  Click pass  ·  Q switch  ·  Esc pause  ·  M mute', FIELD_W / 2, 528);
    if (best) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(`Best result here: ${best}`, FIELD_W / 2, 566);
    }
  }

  function drawFullTime(state) {
    ctx.fillStyle = 'rgba(6,12,26,0.78)';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    const w = 640;
    const h = 400;
    const x = (FIELD_W - w) / 2;
    const y = 150;
    ctx.fillStyle = 'rgba(10,18,36,0.94)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 2.5;
    roundRect(ctx, x, y, w, h, 16);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText('FULL TIME', FIELD_W / 2, y + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${TEAMS[0].name}  ${state.score[0]} – ${state.score[1]}  ${TEAMS[1].name}`, FIELD_W / 2, y + 112);
    const home = state.score[0];
    const away = state.score[1];
    const result = home > away ? 'The Embers take it — the Harbour Lights sing tonight!' : home < away ? 'The Tide take it — the Embers will want the rematch.' : 'Honours even under the lights.';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = '#e9ecef';
    ctx.fillText(result, FIELD_W / 2, y + 152);
    // Stats table.
    const s = state.stats;
    const possTotal = Math.max(1, s.possession[0] + s.possession[1]);
    const rows = [
      ['Shots', s.shots[0], s.shots[1]],
      ['On target', s.onTarget[0], s.onTarget[1]],
      ['Passes', s.passes[0], s.passes[1]],
      ['Saves', s.saves[0], s.saves[1]],
      ['Possession', `${Math.round((s.possession[0] / possTotal) * 100)}%`, `${Math.round((s.possession[1] / possTotal) * 100)}%`],
    ];
    ctx.font = '17px system-ui, sans-serif';
    rows.forEach((row, i) => {
      const ry = y + 196 + i * 30;
      ctx.fillStyle = '#adb5bd';
      ctx.textAlign = 'right';
      ctx.fillText(String(row[1]), FIELD_W / 2 - 90, ry);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(row[0], FIELD_W / 2, ry);
      ctx.fillStyle = '#adb5bd';
      ctx.textAlign = 'left';
      ctx.fillText(String(row[2]), FIELD_W / 2 + 90, ry);
    });
    const pulse = 0.65 + Math.sin(state.titleTime * 4) * 0.35;
    ctx.fillStyle = `rgba(255,210,62,${pulse})`;
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press R for a rematch', FIELD_W / 2, y + h - 30);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6,12,26,0.66)';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', FIELD_W / 2, FIELD_H / 2 - 20);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#ced4da';
    ctx.fillText('Esc to resume', FIELD_W / 2, FIELD_H / 2 + 28);
  }

  /** Paint one frame. `view` says which screen overlays the pitch. */
  function draw(state, view) {
    const t = state.titleTime + state.matchElapsed;
    // Fill the letterbox, then paint the scene in field coordinates.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a1224';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    ctx.clearRect(0, 0, FIELD_W, FIELD_H);
    drawStands(t, state.crowd);
    drawPitch();
    drawGoals();
    // Players, sorted so the lower ones paint over the higher ones.
    const order = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of order) {
      drawPlayer(p, p.idx === state.controlled && view.screen === SCREEN_PLAY, state.ball.owner === p.idx, t);
    }
    drawBall(state.ball);
    drawConfetti(state.confetti);
    drawCharge(state);
    if (view.screen !== SCREEN_TITLE) drawScoreboard(state);
    if (view.screen === SCREEN_PLAY) {
      drawFeed(state);
      drawHints();
    }
    drawBanner(state);
    if (view.screen === SCREEN_TITLE) drawTitle(state, view.best);
    if (view.screen === SCREEN_FULLTIME) drawFullTime(state);
    if (view.screen === SCREEN_PAUSED) drawPaused();
    if (view.muted) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('MUTED — M to unmute', FIELD_W - 16, 84);
    }
  }

  return { draw, screenToField };
}
