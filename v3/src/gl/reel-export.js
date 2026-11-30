import * as THREE from 'three';
import { ReelShader, LOOP } from './reel.js';

// Development only: /?export adds a button that records one loop of the reel (1920 x 1080, no words or scrim) as an MP4.
export function reelExport() {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'pill dark'; b.textContent = 'Export reel, 10s MP4'; b.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:200'; document.body.append(b);
  b.addEventListener('click', async () => {
    const type = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9'].find((t) => window.MediaRecorder?.isTypeSupported(t)); if (!type) { b.textContent = 'This browser cannot record video'; return; }
    b.disabled = true; const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setSize(1920, 1080, false); const s = new ReelShader(r); s.setSize(1920, 1080); s.uniforms.uScrim.value = 0; s.render(null);
    const rec = new MediaRecorder(r.domElement.captureStream(60), { mimeType: type, videoBitsPerSecond: 16e6 }), parts = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const done = new Promise((ok) => { rec.onstop = ok; }); rec.start(); const t0 = performance.now();
    await new Promise((ok) => { const f = () => { const t = (performance.now() - t0) / 1000; if (t >= LOOP) return ok(); s.uniforms.uTime.value = t; s.render(null); b.textContent = `Recording ${t.toFixed(1)} / ${LOOP}s`; requestAnimationFrame(f); }; f(); });
    rec.stop(); await done; const ext = type.includes('mp4') ? 'mp4' : 'webm', blob = new Blob(parts, { type }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `informatie-reel-10s.${ext}`; window.__reelBlob = blob; a.addEventListener('click', (e) => e.stopPropagation()); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); s.dispose(); r.dispose(); b.disabled = false; b.textContent = ext === 'mp4' ? 'Exported. Again?' : 'Exported as WebM: this browser has no MP4 recorder';
  });
}
