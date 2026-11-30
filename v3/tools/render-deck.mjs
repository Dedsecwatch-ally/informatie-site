// Card textures for "Areas of expertise": faces are photographed from the page's own HTML, so edit the copy there and rerun.
// Needs Chrome, ffmpeg and a running server: node tools/render-deck.mjs [http://localhost:4174]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync } from 'node:child_process'; import { encodeToKTX2 } from 'ktx2-encoder'; import { open } from './cdp.mjs';
const out = path.resolve(import.meta.dirname, '../public/media'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), b = await open({ w: 1440, h: 900 }), W = 720, H = 1024, png = {};
await b.nav('file://' + path.resolve(import.meta.dirname, 'gen-deck.html'), 800); png.back = Buffer.from((await b.ev('back()')).split(',')[1], 'base64');
await b.nav(`${process.argv[2] || 'http://localhost:4174'}/what-we-do.html?static`, 3000); await b.ev('document.fonts.ready.then(()=>1)');
await b.ev(`(()=>{const s=document.createElement('style');s.textContent='.deck-card.bake{position:fixed!important;inset:0 auto auto 0;width:360px!important;height:512px;z-index:9999}.bake .deck-face{border-radius:0!important;box-shadow:none!important}.bake .fx-fade{opacity:1!important;transform:none!important}';document.head.append(s);document.querySelectorAll('.deck-card').forEach(c=>document.body.append(c))})()`);
for (const [i, n] of ['research', 'planning', 'evaluation', 'community'].entries()) {
  await b.ev(`document.querySelectorAll('.deck-card').forEach((c,k)=>c.classList.toggle('bake',k===${i}))`); await new Promise((r) => setTimeout(r, 400));
  png[n] = Buffer.from((await b.cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 360, height: 512, scale: 2 } })).result.data, 'base64');
}
await b.close();
for (const [n, d] of Object.entries(png)) {
  const f = `${tmp}/${n}.png`; fs.writeFileSync(f, d); const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H},vflip`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 });
  const k = await encodeToKTX2(new Uint8Array(d), { isUASTC: true, needSupercompression: true, generateMipmap: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, imageDecoder: async () => ({ width: W, height: H, data: new Uint8Array(raw) }) });
  fs.writeFileSync(`${out}/deck-${n}.ktx2`, k); console.log(`deck-${n}`, (k.length / 1024) | 0, 'KB');
}
console.log(tmp);
