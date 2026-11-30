// Our work: the planet's colour texture, and the wide image for the featured project. Needs Chrome and ffmpeg.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { encodeToKTX2 } from 'ktx2-encoder'; import { open } from './cdp.mjs'; import { height } from '../src/gl/helder.js';
const out = path.resolve(import.meta.dirname, '../public/media'), ktx = async (f, width, height_, data, q) => fs.writeFileSync(f, await encodeToKTX2(new Uint8Array(1), { isUASTC: false, qualityLevel: q, generateMipmap: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, imageDecoder: async () => ({ width, height: height_, data }) }));
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), enc = (x) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)));
if (!process.argv.includes('--card')) {
  // row 0 is the south pole; column 0 starts at longitude 0
  const W = 2048, H = 1024, hs = new Float32Array(W * H), px = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) { const la = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(la), r = Math.cos(la); for (let i = 0; i < W; i++) { const lo = ((i + 0.5) / W) * Math.PI * 2; hs[j * W + i] = height(Math.sin(lo) * r, y, Math.cos(lo) * r, 2); } }
  const at = (i, j) => hs[Math.min(H - 1, Math.max(0, j)) * W + ((i % W) + W) % W];
  for (let j = 0; j < H; j++) { const r = Math.max(0.12, Math.cos(((j + 0.5) / H - 0.5) * Math.PI)), s = Math.max(1, Math.round(2 / r)); for (let i = 0; i < W; i++) {
    const h = at(i, j), dx = (at(i + s, j) - at(i - s, j)) / (s * r * 2), dy = (at(i, j + 2) - at(i, j - 2)) / 4, slope = Math.hypot(dx, dy) * (W / 6.283) * 0.15, dent = (at(i + s * 4, j) + at(i - s * 4, j) + at(i, j + 8) + at(i, j - 8)) / 4 - h;
    let c = mix([0.44, 0.31, 0.46], [0.86, 0.66, 0.34], ss(-0.03, 0.12, h)); c = mix(c, [0.60, 0.33, 0.10], ss(0.20, 0.55, slope) * 0.7); c = mix(c, [0.97, 0.83, 0.55], ss(0.26, 0.52, h) * (1 - ss(0.15, 0.45, slope))); c = mix(c, [0.42, 0.26, 0.45], ss(0.006, 0.04, dent) * 0.45); const k = 1 + Math.max(-0.2, Math.min(0.18, -dent * 5)), o = (j * W + i) * 4; px[o] = enc(c[0] * k); px[o + 1] = enc(c[1] * k); px[o + 2] = enc(c[2] * k); px[o + 3] = 255;
  } }
  await ktx(`${out}/helder.ktx2`, W, H, px, 220); console.log('helder.ktx2', (fs.statSync(`${out}/helder.ktx2`).size / 1024) | 0, 'KB');
}
const b = await open(); await b.nav('file://' + path.resolve(import.meta.dirname, 'gen-cards.html'), 1500); const d = await b.ev("card(0,2100,900,0,'#2E4BFF','image/webp',.86)"), f = `${out}/card-01-wide`; fs.writeFileSync(f + '.webp', Buffer.from(d.split(',')[1], 'base64')); await b.close();
const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f + '.webp', '-vf', 'scale=2048:880,vflip', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 }); await ktx(f + '.ktx2', 2048, 880, new Uint8Array(raw), 235); console.log(b.logs.join('\n') || 'featured card rendered');
