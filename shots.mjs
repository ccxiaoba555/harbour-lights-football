// Takes the screenshots in shots.json: for each entry, opens game/?query,
// waits for window.__shotReady, captures a JPEG and writes it to
// screenshots/. Run: node22 shots.mjs (from the work dir).
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from '/home/hatch/workspace/makefun/node_modules/ws/index.js';

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome';
const PORT = 9341;
const SHOTS = JSON.parse(fs.readFileSync('/home/hatch/workspace/makefun/best-soccer-game-20261207-1600/shots.json', 'utf8'));
const OUT = '/home/hatch/workspace/makefun/best-soccer-game-20261207-1600/screenshots';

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
const getJson = (pathName) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: PORT, path: pathName }, (res) => {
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

for (const shot of SHOTS) {
  await send('Page.navigate', { url: `http://localhost:8903/${shot.query}` });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    ready = await evalJs('window.__shotReady === true');
    if (ready) break;
  }
  if (!ready) {
    console.log(`FAIL ${shot.name}: shot never became ready`);
    continue;
  }
  await sleep(200);
  const snap = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  const file = path.join(OUT, shot.name);
  fs.writeFileSync(file, Buffer.from(snap.data, 'base64'));
  const size = fs.statSync(file).size;
  console.log(`${shot.name}: ${size} bytes${size > 262144 ? ' OVER 256KiB!' : ''}`);
}
console.log('console errors:', consoleErrors.length ? consoleErrors : 'none');
ws.close();
chrome.kill();
server.kill();
process.exit(consoleErrors.length ? 1 : 0);
