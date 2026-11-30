import { clamp } from '../ui/dom.js';

// A heap of small shapes: 2D Verlet particles that fall, settle, part around [data-avoid] elements and the pointer.
// It comes to rest and stops drawing. Fixed 60 Hz steps, drawn in between on faster screens.
const STEP = 1 / 60, G = 0.25, DAMP = 0.965, ITER = 9;
const SHAPES = [
  (c, r) => c.rect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64),
  (c, r) => c.arc(0, 0, r * 0.92, 0, 7),
  (c, r) => { c.moveTo(0, -r * 1.05); c.lineTo(r, r * 0.8); c.lineTo(-r, r * 0.8); c.closePath(); },
  (c, r) => { const t = r * 0.19; c.rect(-r, -t, r * 2, t * 2); c.rect(-t, -r, t * 2, r * 2); },
];

export class Field {
  constructor(host, canvas, low) {
    Object.assign(this, { host, canvas, low, c: canvas.getContext('2d'), n: 0, acc: 0, calm: 0, ptr: null, pvx: 0, pvy: 0, sy: scrollY, seen: true });
    this.io = new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; }); this.io.observe(host);
    this.resize(true);
  }
  measure() {
    const b = this.host.getBoundingClientRect(); this.W = b.width; this.H = b.height;
    this.avoid = [...this.host.querySelectorAll('[data-avoid]')].map((el) => { const r = el.getBoundingClientRect(), pill = r.width > 60, k = pill ? r.height / 2 : 9; return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, hw: pill ? r.width / 2 - k : 0, r: k + this.d * 0.62 }; });
  }
  resize(drop = false) {
    const dpr = Math.min(devicePixelRatio || 1, 2); this.d = this.d || 16; this.measure(); const { W, H } = this;
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr); this.dpr = dpr;
    // the surface just laps the descenders of the headline
    const b = this.host.getBoundingClientRect(), h1 = this.host.querySelector('h1').getBoundingClientRect(), fill = clamp(H - (h1.bottom - b.top) + H * 0.005, H * 0.2, H * 0.42), max = this.low ? 1100 : 3000;
    this.d = Math.max(W < 700 ? 13 : 16, Math.sqrt((W * fill) / (0.72 * max))); this.measure();
    const d = this.d, rowH = d * 0.866, cols = Math.max(2, Math.floor(W / d)), n = Math.round((W * fill) / (d * rowH * 0.83));
    const seeded = (i) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };
    ['x', 'y', 'ox', 'oy', 'a', 'w'].forEach((k) => { this[k] = new Float32Array(n); }); this.k = new Uint8Array(n); this.next = new Int32Array(n); this.n = n;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols, x = (col + 0.5 + (row % 2) * 0.5 - 0.25) * (W / cols) + (seeded(i) - 0.5) * d * 0.3, y = H - d / 2 - row * rowH + (seeded(i + 9) - 0.5) * d * 0.3;
      // kinds gather in loose drifts rather than an even mix
      const m = Math.sin(x * 0.011 + 1.3) + Math.sin(y * 0.017 + x * 0.006) + Math.sin((x - y) * 0.007 + 4) + (seeded(i + 31) - 0.5) * 2.6;
      this.k[i] = m > 0.95 ? 0 : m > 0 ? 1 : m > -0.95 ? 2 : 3; this.a[i] = seeded(i + 57) * 6.283;
      this.w[i] = (0.8 + seeded(i + 83) * 0.2) * d * 0.5; // uneven girth keeps the heap from setting into a grid
      this.x[i] = this.ox[i] = x; this.y[i] = this.oy[i] = drop ? y - H - seeded(col + 77) * 110 - row * d * 0.35 : y;
    }
    this.gw = Math.ceil(W / d) + 1; this.gh = Math.ceil(H / d) + 1; this.head = new Int32Array(this.gw * this.gh);
    const size = Math.ceil(d * dpr) + 4, r = d * 0.27 * dpr; this.sprites = SHAPES.map((f) => { const s = document.createElement('canvas'); s.width = s.height = size; const c = s.getContext('2d'); c.translate(size / 2, size / 2); c.fillStyle = '#fff'; c.beginPath(); f(c, r); c.fill(); return s; });
    this.calm = 0;
  }
  // Reduced motion: the heap already at rest.
  still() { this.resize(false); for (let i = 0; i < 140; i++) this.step(0); this.draw(1); }
  point(cx, cy) { const b = this.host.getBoundingClientRect(), x = cx - b.left, y = cy - b.top; if (this.ptr) { this.pvx = clamp(this.pvx + (x - this.ptr.x), -40, 40); this.pvy = clamp(this.pvy + (y - this.ptr.y), -40, 40); } this.ptr = { x, y }; this.calm = 0; }
  leave() { this.ptr = null; this.calm = 0; }
  fence(i) {
    const { x, y, W, H } = this, e = this.d / 2; if (x[i] < e) x[i] = e; else if (x[i] > W - e) x[i] = W - e; if (y[i] > H - e) y[i] = H - e;
    for (const o of this.avoid) { const dx = x[i] - clamp(x[i], o.x - o.hw, o.x + o.hw), dy = y[i] - o.y, q = dx * dx + dy * dy; if (q < o.r * o.r) { const l = Math.sqrt(q) || 1, p = o.r - l; x[i] += (dx / l) * p; y[i] += ((q ? dy : -1) / l) * p; } }
  }
  step(kick) {
    const { x, y, ox, oy, a, w, n, d, gw, gh, head, next, ptr } = this, vmax = d * 0.9, R = this.W < 700 ? 60 : 96; let top = 0;
    for (let i = 0; i < n; i++) {
      let vx = (x[i] - ox[i]) * DAMP, vy = (y[i] - oy[i]) * DAMP;
      if (ptr) { const dx = x[i] - ptr.x, dy = y[i] - ptr.y, q = dx * dx + dy * dy; if (q < R * R) { const l = Math.sqrt(q) || 1, f = 1 - l / R; vx += (dx / l) * f * 2.6 + this.pvx * f * 0.1; vy += (dy / l) * f * 2.6 + this.pvy * f * 0.1; } }
      vy += G + kick; const s = Math.hypot(vx, vy); if (s > vmax && y[i] > 0) { vx *= vmax / s; vy *= vmax / s; }
      ox[i] = x[i]; oy[i] = y[i]; x[i] += vx; y[i] += vy;
    }
    this.pvx *= 0.7; this.pvy *= 0.7; head.fill(-1);
    for (let i = 0; i < n; i++) { const c = clamp((x[i] / d) | 0, 0, gw - 1) + clamp((y[i] / d) | 0, 0, gh - 1) * gw; next[i] = y[i] < -d ? -2 : head[c]; if (next[i] !== -2) head[c] = i; }
    for (let t = 0; t < ITER; t++) {
      for (let gy = gh - 1; gy >= 0; gy--) for (let gx = 0; gx < gw; gx++) for (let i = head[gx + gy * gw]; i >= 0; i = next[i]) {
        for (let k = 0; k < 5; k++) { // this cell and the four ahead of it: every pair once
          const nx = gx + (k === 0 ? 0 : k === 1 ? 1 : k - 3), ny = gy - (k > 1 ? 1 : 0); if (nx < 0 || nx >= gw || ny < 0) continue;
          for (let j = k ? head[nx + ny * gw] : next[i]; j >= 0; j = next[j]) { const dx = x[j] - x[i], dy = y[j] - y[i], q = dx * dx + dy * dy, e = w[i] + w[j]; if (q < e * e && q > 1e-6) { const l = Math.sqrt(q), m = ((e - l) / l) * 0.44; x[i] -= dx * m; y[i] -= dy * m; x[j] += dx * m; y[j] += dy * m; } }
        }
      }
      for (let i = 0; i < n; i++) this.fence(i);
    }
    for (let i = 0; i < n; i++) { const vx = x[i] - ox[i], s = Math.abs(vx) + Math.abs(y[i] - oy[i]); if (s > 0.06) a[i] += vx * 0.045; top += s; }
    // at rest once the average particle has all but stopped
    this.calm = !ptr && top / n < 0.12 ? this.calm + 1 : 0;
  }
  draw(f) {
    const { c, x, y, ox, oy, a, k, n, dpr, sprites, d, H } = this, s = sprites[0].width, h = s / 2; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (let i = 0; i < n; i++) { const py = oy[i] + (y[i] - oy[i]) * f; if (py < -d || py > H + d) continue; const px = ox[i] + (x[i] - ox[i]) * f, co = Math.cos(a[i]), si = Math.sin(a[i]); c.setTransform(co, si, -si, co, px * dpr, py * dpr); c.drawImage(sprites[k[i]], -h, -h); }
  }
  update(dt) {
    const dy = scrollY - this.sy; this.sy = scrollY; if (!this.seen) return; if (Math.abs(dy) > 1) this.calm = 0; if (this.calm > 40) return;
    this.acc = Math.min(this.acc + dt, STEP * 3); const kick = -clamp(dy * 0.012, -0.3, 0.75);
    while (this.acc >= STEP) { this.step(kick); this.acc -= STEP; } this.draw(this.acc / STEP);
  }
}
