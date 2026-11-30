// Generated room tone and ticks. Nothing is created until the visitor turns sound on.
let ctx, master, on = false;
function start() {
  ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  const buf = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), d = buf.getChannelData(0); let l = 0;
  for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3; }
  const fade = ctx.sampleRate; for (let i = 0; i < fade; i++) { const t = i / fade; d[i] = d[i] * t + d[d.length - fade + i] * (1 - t); }
  const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; n.loopEnd = 5; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; n.connect(f).connect(master); n.start();
  for (const [hz, g] of [[110, 0.05], [165, 0.025], [220.6, 0.015]]) { const o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.value = hz; a.gain.value = g; o.connect(a).connect(master); o.start(); }
}
export const sound = {
  set(v) { on = v; if (v && !ctx) start(); if (!ctx) return; if (v) ctx.resume(); master.gain.setTargetAtTime(v ? 0.22 : 0, ctx.currentTime, 0.5); if (!v) setTimeout(() => !on && ctx.suspend(), 2200); },
  tick() { if (!on || !ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.04); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.07); },
  pause() { if (ctx) ctx.suspend(); }, resume() { if (ctx && on) ctx.resume(); },
};
