import * as THREE from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { clamp, lerp, ss, damp } from './stage.js';
import TYPE from './type.json';

// The words of the cinematic, as geometry in the figure's own scene: the depth buffer keeps the figure in front.
export const WORD_Z = -4, LINE_Z = -3, HALO_Z = -0.5, CLEAR = 0.064, REST = 5.4;
const TAN = Math.tan((16 * Math.PI) / 180), OPEN = (8 * Math.PI) / 180, SPLIT = 0.4, EXIT = 0.8;
const CAP = TYPE.word.capHeight / TYPE.word.resolution, TRACK = -0.02, OFF = 1.12;
const white = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.4), toneMapped: false, transparent: true, side: THREE.DoubleSide, fog: false });
// Dark pads behind each joint: [joint, size, rise]
const PADS = [['head', 1.0, 0.24], ['torso', 1.15, 0.28], ['torso', 1.0, 0.02], ['upperL', 0.8, -0.12], ['upperR', 0.8, -0.12], ['foreL', 0.85, -0.18], ['foreR', 0.85, -0.18], ['thighL', 0.66, -0.16], ['thighR', 0.66, -0.16], ['shinL', 0.66, -0.2], ['shinR', 0.66, -0.2], ['shinL', 0.6, -0.44], ['shinR', 0.6, -0.44]];

export class Word {
  constructor(scene, who) {
    this.who = who; this.w = this.h = 0; this.fw = 0.48; this.fh = 1.29; this.seen = false; this.box = { l: 0, r: 0, t: 0, b: 0 }; this.v = new THREE.Vector3();
    const font = new Font(TYPE.word); this.lineFont = new Font(TYPE.line); this.mat = white(); this.lineMat = white(); this.word = new THREE.Group(); this.lines = new THREE.Group(); this.lines.position.z = LINE_Z; scene.add(this.word, this.lines);
    // inner letter first, so index 0 sits beside the gap on both sides
    const make = (c, side, i) => { const g = new TextGeometry(c, { font, size: 1, depth: 0.02, curveSegments: 14 }); g.computeBoundingBox(); const b = g.boundingBox, w = b.max.x - b.min.x; g.translate(-(b.min.x + b.max.x) / 2, -CAP / 2, -0.01); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 2; this.word.add(m); return { m, w, side, i, ha: TYPE.word.glyphs[c].ha / TYPE.word.resolution }; };
    this.L = ['Y', 'E', 'B'].map((c, i) => make(c, -1, i)); this.R = ['O', 'N', 'D'].map((c, i) => make(c, 1, i));
    // distance from the gap to each letter's inner edge, and the length of each half
    for (const S of [this.L, this.R]) { let x = 0; S.forEach((a) => { a.o = x + (a.ha - a.w) / 2; x += a.ha + TRACK; }); S.len = x - TRACK; S.base = S[0].o; S.forEach((a) => { a.o -= S.base; }); }
    this.total = this.L.len + this.R.len;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); [[0, 1], [0.45, 0.8], [0.75, 0.25], [1, 0]].forEach(([s, a]) => gr.addColorStop(s, `rgba(0,0,0,${a})`)); c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    this.haloMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), color: 0x000000, transparent: true, depthWrite: false, toneMapped: false, fog: false }); this.halo = new THREE.Group(); scene.add(this.halo);
    this.pads = PADS.map(([n, s, dy]) => { const o = new THREE.Sprite(this.haloMat); o.scale.setScalar(s * 0.84); o.renderOrder = 3; this.halo.add(o); return { o, n, dy }; });
    this.parts = []; who.root.traverse((m) => { if (m.isMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); this.parts.push(m); } });
  }
  // The statement, set like its HTML copy: two columns either side of the figure, or above and below it.
  layout(w, h) {
    this.w = w; this.h = h; const wide = w > 860 && w >= h, px = clamp(w * 0.031, 24, 54.4), pad = wide ? w * 0.05 : 24, col = wide ? w * 0.3 : w - 48, lh = px * 1.14, R = TYPE.line.resolution, G = TYPE.line.glyphs;
    this.lines.children.slice().forEach((m) => { m.geometry.dispose(); this.lines.remove(m); });
    const span = (s) => [...s].reduce((a, c) => a + (G[c].ha / R + 0.015) * px, 0);
    [...document.querySelectorAll('.cine-h > span')].forEach((el, i) => {
      const rows = []; el.textContent.trim().toUpperCase().split(/\s+/).forEach((wd) => { const t = rows.length ? rows.at(-1) + ' ' + wd : wd; if (rows.length && span(t) <= col) rows[rows.length - 1] = t; else rows.push(wd); });
      rows.forEach((s, k) => {
        const x0 = !wide ? (w - span(s)) / 2 : i ? w - pad - col : pad + col - span(s), y0 = wide ? h / 2 + (k - (rows.length - 1) / 2) * lh + px * 0.36 : i ? h - 100 - (rows.length - 1 - k) * lh : 110 + px * 0.85 + k * lh; let x = x0;
        for (const c of s) { if (c !== ' ') { const m = new THREE.Mesh(new TextGeometry(c, { font: this.lineFont, size: px, depth: 0.001, curveSegments: 6 }), this.lineMat); m.position.set(x - w / 2, h / 2 - y0, 0); m.renderOrder = 1; m.frustumCulled = false; this.lines.add(m); } x += (G[c].ha / R + 0.015) * px; }
      });
    });
    this.stale = true;
  }
  // The figure's box on screen, in clip units, from every part's own oriented box.
  measure(cam) {
    const b = this.box, v = this.v; b.l = b.b = 9; b.r = b.t = -9; cam.updateMatrixWorld(); this.who.root.updateMatrixWorld(true);
    for (const m of this.parts) { const { min, max } = m.geometry.boundingBox; for (let i = 0; i < 8; i++) { v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse); if (v.z > -0.1) v.z = -0.1; v.applyMatrix4(cam.projectionMatrix); b.l = Math.min(b.l, v.x); b.r = Math.max(b.r, v.x); b.b = Math.min(b.b, v.y); b.t = Math.max(b.t, v.y); } }
    return b;
  }
  // u: 0 to 0.4 the word parts, 0.4 to 0.8 it leaves by the sides, after that it is gone.
  update(u, op, lineOp, cam, fit, dt) {
    const st = this, asp = st.w / st.h, show = op > 0.002 && u < EXIT + 0.01; st.lines.visible = lineOp > 0.002; st.word.visible = show; st.halo.visible = (show || st.lines.visible) && u < EXIT; st.mat.opacity = op; st.lineMat.opacity = lineOp;
    if (st.stale) { st.lines.scale.setScalar((2 * (REST * fit - LINE_Z) * TAN) / st.h); st.lines.scale.z = 1; st.stale = false; }
    if (!st.halo.visible && !show) return; const F = st.measure(cam);
    for (const p of st.pads) { const v = p.o.position; st.who.j[p.n].localToWorld(v.set(0, p.dy, 0)); const z = Math.min(v.z, 0) + HALO_Z, k = (cam.position.z - z) / Math.max(0.3, cam.position.z - v.z); v.x *= k; v.y *= k; v.z = z; } this.haloMat.opacity = 0.8 * Math.max(op, lineOp);
    if (!show) return;
    const D = REST * fit, D4 = D - WORD_Z, camD = cam.position.z - WORD_Z, tall = asp < 1, s = clamp(u / SPLIT), t = ss(SPLIT, EXIT, u);
    // the figure's size at rest, frozen once it starts to move: it sets the letter size
    if (u < SPLIT) { const a = Math.min(0.49, Math.max(Math.abs(F.l), Math.abs(F.r)) * D * TAN * asp), b = Math.max(Math.abs(F.t), Math.abs(F.b)) * D * TAN; st.fw = st.seen ? damp(st.fw, a, 4, dt) : a; st.fh = st.seen ? damp(st.fh, b, 4, dt) : b; st.seen = true; }
    const hw = TAN * asp, fn = st.fw / (D * hw), sin = Math.sin(OPEN), cos = Math.cos(OPEN), go = (i) => { const q = clamp(s * 1.2 - (2 - i) * 0.1); return q * q * (3 - 2 * q); };
    if (!tall) {
      // big enough that only Y and O meet the figure, small enough that both halves stay in frame when parted
      const k = Math.min((0.92 * 2 * D4 * hw) / st.total, (0.6 * 2 * D4 * TAN) / CAP, Math.max((st.fw * (D4 / D) * 1.03) / (Math.min(st.L[0].ha, st.R[0].ha) - 0.03), ((1 - fn - 2 * CLEAR - 0.09) * D4 * hw) / (Math.max(st.L.len, st.R.len) + 0.18)));
      for (const S of [st.L, st.R]) {
        const g = S[0].side, rest = -0.01 * k + g * S.base * k, parted = Math.max(Math.abs(rest + g * 1.2 * st.fw) / (D4 * hw), fn + 2 * CLEAR), away = lerp(parted, OFF, t), need = (g < 0 ? -F.l : F.r) + 2 * CLEAR, edge = Math.max(away, need);
        for (const a of S) { const q = go(a.i), r = OPEN * q, half = (a.w * k) / 2, out = k * (a.o + 0.05 * a.i * q), z = half * sin * q, x1 = edge * (camD - z) * hw; a.m.scale.setScalar(k); a.m.rotation.set(0, g * r, 0); a.m.position.set(g * (lerp(g * rest, x1, q) + out + half * lerp(1, cos, q)), 0, WORD_Z); }
      }
    } else {
      const hh = TAN, k = Math.min((0.84 * 2 * D4 * hw) / Math.max(st.L.len, st.R.len), ((0.98 - st.fh / (D * TAN) - 2 * CLEAR * asp) * D4 * hh) / CAP), c = 2 * CLEAR * asp;
      for (const S of [st.L, st.R]) {
        const g = -S[0].side, F0 = g > 0 ? F.t : -F.b, rest = 0.07 * k, edge = Math.max(lerp(Math.max((rest + 1.2 * st.fw) / (D4 * hh), F0 + c), OFF, t), F0 + c);
        for (const a of S) { const col = S[0].side < 0 ? 2 - a.i : a.i, q = go(Math.abs(col - 1) * 2), half = (CAP * k) / 2, z = half * sin * q, y1 = edge * (camD - z) * hh; a.m.scale.setScalar(k); a.m.rotation.set(-g * OPEN * q, 0, 0); a.m.position.set(a.side * k * (a.o + a.w / 2 - S.len / 2 + S.base), g * (lerp(rest, y1, q) + half * lerp(1, cos, q) + Math.abs(col - 1) * 0.05 * k * q), WORD_Z); }
      }
    }
  }
}
