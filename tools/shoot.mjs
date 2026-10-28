/*
 * CDP screenshot helper for the book model.
 *
 *   node tools/shoot.mjs http://127.0.0.1:8123/ shots/default.png front 1440 900
 *
 * Launches a throwaway headless Edge, waits for the 3D scene to settle, then
 * captures the viewport over the DevTools protocol. This avoids the flaky
 * --screenshot timing in headless Edge and lets us force a specific view.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const out = path.resolve(process.argv[3] || 'shots/shot.png');
const view = process.argv[4] || 'default';
const width = Number(process.argv[5] || 1440);
const height = Number(process.argv[6] || 900);
const extra = process.argv[7] || '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (_) {}
    await sleep(160);
  }
  throw new Error('timeout waiting for ' + label);
}

let proc;
let port = 9333;
for (let i = 0; i < 20; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(300) });
    if (r.ok) port += 1;
  } catch (_) {
    break;
  }
}

const profile = path.join(process.env.TEMP || '.', 'camus-cdp-' + Date.now());
const args = [
  '--headless=new',
  '--disable-gpu',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--remote-allow-origins=*',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  `--window-size=${width},${height}`,
  'about:blank',
];

let ws;
try {
  proc = spawn(EDGE, args, { stdio: 'ignore', windowsHide: true });
  const version = await waitFor(async () => {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(500) });
    return r.ok ? r.json() : null;
  }, 15000, 'debugger');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page') || targets[0];
  if (!page) throw new Error('no page target');

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let seq = 0;
  const pending = new Map();
  const events = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      const list = events.get(msg.method);
      if (list) {
        events.delete(msg.method);
        for (const fn of list) fn(msg.params);
      }
    }
  };
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  const waitEvent = (method, timeout) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout waiting for ' + method)), timeout);
      const list = events.get(method) || [];
      list.push((p) => {
        clearTimeout(timer);
        resolve(p);
      });
      events.set(method, list);
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const loaded = waitEvent('Page.loadEventFired', 30000);
  await send('Page.navigate', { url });
  await loaded;

  const ready = await send('Runtime.evaluate', {
    awaitPromise: true,
    returnByValue: true,
    expression: `(async () => {
      await new Promise((resolve) => {
        const t = setInterval(() => {
          if (window.__camus && document.body.classList.contains('ready')) {
            clearInterval(t); resolve();
          }
        }, 120);
        setTimeout(() => { clearInterval(t); resolve(); }, 25000);
      });
      return !!(window.__camus && document.body.classList.contains('ready'));
    })()`,
  });
  if (!ready.result || !ready.result.value) throw new Error('scene never became ready');

  const views = String(view).split(',').map((s) => s.trim()).filter(Boolean);
  for (const v of views) {
    const metrics = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        window.__camus.settle(${JSON.stringify(v)});
        ${extra ? `try { ${extra} } catch (e) { return { ok: false, error: String(e) }; }` : ''}
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const cv = document.getElementById('scene');
        const r = cv.getBoundingClientRect();
        return {
          ok: true,
          camera: window.__camus.camera.position.toArray(),
          inner: [innerWidth, innerHeight],
          dpr: devicePixelRatio,
          canvas: [cv.width, cv.height],
          rect: [r.left, r.top, r.width, r.height],
          doc: [document.documentElement.clientWidth, document.documentElement.clientHeight],
        };
      })()`,
    });
    console.log(JSON.stringify(metrics.result && metrics.result.value));

    await sleep(500);
    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
    });
    let target = out;
    if (views.length > 1) {
      const ext = path.extname(out);
      target = out.slice(0, -ext.length) + '-' + v + ext;
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, Buffer.from(shot.data, 'base64'));
    console.log('wrote ' + target);
  }
} catch (err) {
  console.error('shoot failed:', err.message);
  process.exitCode = 1;
} finally {
  try {
    if (ws) ws.close();
  } catch (_) {}
  try {
    if (proc) proc.kill();
  } catch (_) {}
  await sleep(300);
  try {
    await fs.rm(profile, { recursive: true, force: true });
  } catch (_) {}
}
