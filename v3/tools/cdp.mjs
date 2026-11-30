import { spawn } from 'node:child_process'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open({ w = 1440, h = 900, args = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inf-')), port = 9400 + Math.floor(Math.random() * 500);
  const p = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--allow-file-access-from-files', `--window-size=${w},${h}`, ...args, 'about:blank'], { stdio: 'ignore' });
  let pg; for (let i = 0; i < 60 && !pg; i++) { try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* starting */ } await sleep(200); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = {}, logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) pend[m.id]?.(m); else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.args.map((a) => a.value || a.description).join(' ').slice(0, 1500)); };
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = (m) => { delete pend[i]; r(m); }; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  const shot = async (f) => { const r = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); };
  const size = (width, height, mobile = false, deviceScaleFactor = 1) => cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
  const nav = async (u, wait = 3000) => { await cmd('Page.navigate', { url: u }); await sleep(wait); };
  await cmd('Page.enable'); await cmd('Runtime.enable'); await size(w, h);
  return { cmd, ev, shot, size, nav, logs, close: async () => { await cmd('Browser.close').catch(() => {}); p.kill(); } };
}
