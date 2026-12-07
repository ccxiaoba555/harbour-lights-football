// Live interaction test for Harbour Lights Football via raw CDP
// (no Playwright dep). Launches headless Chromium, opens the game, and plays
// with REAL keyboard and mouse input: title -> kick off -> dribble, pass,
// shoot, pause, and a scripted full match to full time. Fails on console
// errors, on any step of the chain not landing, or on no full time.
import { spawn } from 'node:child_process';
import http from 'node:http';
import WebSocket from '/home/hatch/workspace/makefun/node_modules/ws/index.js';

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome';
const PORT = 9342;
const URL = 'http://localhost:8903/';

const server = spawn('/home/hatch/workspace/makefun/node22/bin/node', ['serve.ts', '--port', '8903'], {
  cwd: '/home/hatch/workspace/makefun/best-soccer-game-20261207-1600',
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 800));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: PORT, path }, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => resolve(JSON.parse(d)));
  }).on('error', reject);
});

let target;
for (let i = 0; i < 40; i++) {
  try { const list = await getJson('/json/list'); target = list.find((t) => t.type === 'page'); if (target) break; } catch { /* not up yet */ }
  await sleep(250);
}
if (!target) { console.log('FAIL no CDP target'); chrome.kill(); server.kill(); process.exit(1); }

const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((r) => ws.on('open', r));
let id = 0;
const pending = new Map();
const consoleErrors = [];
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id;
  pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
ws.on('message', (raw) => {
  const msg = JSON.parse(raw);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
});
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.value;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: URL });
await sleep(1500);

const failures = [];
const check = (label, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
  if (!cond) failures.push(label);
};

async function key(code, type, ms = 120) {
  await send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: 0 });
  if (type === 'keyDown') await sleep(ms);
  if (type === 'rawKeyDown') await sleep(ms);
}
async function keyTap(code) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: 0 });
  await sleep(90);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: 0 });
  await sleep(60);
}
async function keyHold(code, ms) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: 0 });
  await sleep(ms);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: 0 });
  await sleep(60);
}
async function clickAt(cx, cy) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  await sleep(250);
}

const state = async () => evalJs(`(() => {
  const v = window.__soccer; if (!v) return null;
  const s = v.state;
  return {
    screen: v.screen(),
    phase: s.phase,
    score: [...s.score],
    clock: s.clock().text,
    half: s.half,
    controlled: s.controlled,
    ballOwner: s.ball.owner,
    ballX: Math.round(s.ball.x),
    ballY: Math.round(s.ball.y),
    passes: [...s.stats.passes],
    shots: [...s.stats.shots],
    feed: s.feed.map((f) => f.text),
  };
})()`);

// --- Title -> kick off ---
check('title screen at load', (await state()).screen === 'title');
await keyTap('Enter');
await sleep(400);
let st = await state();
check('playing after Enter', st.screen === 'play');
check('phase is kickoff or play', st.phase === 'kickoff' || st.phase === 'play');
// During the kick-off countdown the taker still holds the ball.
check('home has the ball at kick-off', st.ballOwner !== null && st.ballOwner < 6);
await sleep(1500);
st = await state();
check('phase is play after countdown', st.phase === 'play');

// Give the controlled man the ball in a clear spot so the input checks are
// deterministic: the AI otherwise passes or loses it before the test acts,
// and a presser standing on him can shove the dribble backwards.
const giveBall = async () => {
  await evalJs(`(() => {
    const v = window.__soccer;
    const me = v.world.players[v.world.controlled];
    me.x = 400; me.y = 360; me.faceX = 1; me.faceY = 0;
    v.world.ball.owner = v.world.controlled;
    v.world.ball.receiver = null;
    v.world.ball.x = 416; v.world.ball.y = 360;
    return true;
  })()`);
  await sleep(150);
};

// Wait until the match is in open play (a goal celebration swallows inputs).
async function waitForPlay(ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await state();
    if (s.phase === 'play') return true;
    await sleep(200);
  }
  return false;
}

// --- Dribble right with D, then pass with Space ---
await giveBall();
const xBefore = (await state()).ballX;
await keyHold('KeyD', 900);
st = await state();
check('ball moved right while dribbling', st.ballX > xBefore + 20);
await giveBall();
const passesBefore = (await state()).passes[0];
const passerBefore = (await state()).ballOwner;
await keyTap('Space');
await sleep(1000);
st = await state();
check('pass registered', st.passes[0] > passesBefore);
check('ball changed hands after pass', st.ballOwner !== null && st.ballOwner !== passerBefore);

// --- Charge a shot with X and release ---
await giveBall();
await keyHold('KeyX', 500);
await sleep(400);
st = await state();
check('a shot was taken (or ball loose after strike)', st.shots[0] >= 1 || st.ballOwner === null);

// --- Pause and resume with Esc ---
await waitForPlay();
await keyTap('Escape');
await sleep(300);
check('Esc pauses', (await state()).screen === 'paused');
await keyTap('Escape');
await sleep(300);
check('Esc resumes', (await state()).screen === 'play');

// --- Click to pass toward a spot ---
// Retry a few times: a goal scored mid-check puts the match in its
// celebration phase, which swallows the click.
let clickPassed = false;
for (let attempt = 0; attempt < 3 && !clickPassed; attempt++) {
  await waitForPlay();
  await giveBall();
  if ((await state()).phase !== 'play') continue;
  const pxBefore = (await state()).passes[0];
  await clickAt(900, 300);
  await sleep(800);
  st = await state();
  clickPassed = st.passes[0] > pxBefore;
}
check('click pass registered', clickPassed);

// --- Scripted full match: fast-forward the clock to full time ---
await evalJs(`(() => { const v = window.__soccer; v.world.half = 2; v.world.matchElapsed = 179.2; return true; })()`);
await sleep(2500);
st = await state();
check('full time reached', st.phase === 'fulltime' && st.screen === 'fulltime');
check('clock shows 90:00', st.clock === '90:00');

// --- Rematch with R ---
await keyTap('KeyR');
await sleep(1200);
st = await state();
check('rematch restarts (kickoff/play)', st.phase === 'kickoff' || st.phase === 'play');
check('score reset', st.score[0] === 0 && st.score[1] === 0);

// --- Console errors ---
console.log('console errors:', consoleErrors.length ? consoleErrors : 'none');
if (consoleErrors.length) failures.push('console errors');

ws.close();
chrome.kill();
server.kill();
if (failures.length) {
  console.log(`FAILED: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('LIVE TEST PASSED');
process.exit(0);
