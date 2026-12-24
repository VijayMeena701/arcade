// Play-page layout audit: chrome size, playfield size, bar overflow, and CLS for every game.
// Usage: npm run dev (port 3000) in another shell, then: node scripts/layout-audit.mjs [gameId ...]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.AUDIT_URL ?? 'http://localhost:3000';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const PORT = 9300 + Math.floor(Math.random() * 500);
const OUT = '/tmp/layout';
mkdirSync(OUT, { recursive: true });

const allIds = [...readFileSync(new URL('../data/games.ts', import.meta.url), 'utf8').matchAll(/^\s+id: '([^']+)'/gm)].map((m) => m[1]);
const ids = process.argv.slice(2).length ? process.argv.slice(2) : allIds;
const viewports = [
  { label: 'desktop', w: 1280, h: 720, mobile: false },
  { label: 'wide', w: 1920, h: 1080, mobile: false },
  { label: 'phone', w: 390, h: 780, mobile: true },
  { label: 'phoneL', w: 844, h: 390, mobile: true },
  { label: 'narrow', w: 360, h: 740, mobile: true },
];

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 40 && !page; i++) {
  await new Promise((r) => setTimeout(r, 250));
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
}
if (!page) { console.error('Chrome did not start'); chrome.kill(); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

const MEASURE = `new Promise((resolve) => {
  let cls = 0;
  const obs = new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value; });
  obs.observe({ type: 'layout-shift', buffered: true });
  setTimeout(() => {
    obs.disconnect();
    const header = document.querySelector('header');
    const main = document.querySelector('main');
    const mr = main.getBoundingClientRect();
    let best = null, bestA = 0;
    for (const el of main.querySelectorAll('canvas, [class*="board" i], [class*="tableau" i], [class*="table" i]:not(table), [class*="felt" i], [class*="lawn" i], [class*="stage" i], [class*="grid" i]')) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height > bestA && r.width <= innerWidth + 2) { bestA = r.width * r.height; best = r; }
    }
    resolve({
      barH: header ? Math.round(header.getBoundingClientRect().height) : 0,
      above: Math.round(mr.top),
      below: Math.round(innerHeight - mr.bottom),
      board: best ? Math.round(best.width) + 'x' + Math.round(best.height) : '-',
      overflow: header ? header.scrollWidth > header.clientWidth + 1 : false,
      cls: Math.round(cls * 10000) / 10000,
    });
  }, 1200);
})`;

await send('Page.enable');
const failures = [];
console.log('viewport game            bar above below board       cls     overflow');
for (const vp of viewports) {
  await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile });
  for (const id of ids) {
    await send('Page.navigate', { url: `${BASE}/play/${id}` });
    await new Promise((r) => setTimeout(r, 1800));
    const m = await evaluate(MEASURE);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/${vp.label}-${id}.png`, Buffer.from(shot.result.data, 'base64'));
    console.log(`${vp.label.padEnd(8)} ${id.padEnd(16)} ${String(m.barH).padStart(3)} ${String(m.above).padStart(5)} ${String(m.below).padStart(5)} ${m.board.padEnd(11)} ${String(m.cls).padEnd(7)} ${m.overflow}`);
    if (m.cls > 0.001) failures.push(`${vp.label}/${id}: CLS ${m.cls}`);
    if (m.overflow) failures.push(`${vp.label}/${id}: command bar overflows`);
  }
}
ws.close();
chrome.kill();
console.log(`\nScreenshots: ${OUT}/<viewport>-<game>.png`);
if (failures.length) { console.error('FAILURES:\n  ' + failures.join('\n  ')); process.exit(1); }
console.log('No CLS or bar-overflow failures.');
process.exit(0);
