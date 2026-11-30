// Vivid images for the home page's featured-work cards (webp, then KTX2). Needs Chrome and ffmpeg.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { encodeToKTX2 } from 'ktx2-encoder'; import { open } from './cdp.mjs';
const out = path.resolve(import.meta.dirname, '../public/media'), b = await open(), ACC = ['#2E4BFF', '#FFB21E', '#12C8B4', '#FF4A1C'];
await b.nav('file://' + path.resolve(import.meta.dirname, 'gen-cards.html'), 1500); if (b.logs.length) console.log(b.logs[0]);
for (let i = 0; i < 12; i++) {
  const f = `${out}/card-${String(i + 1).padStart(2, '0')}`, d = await b.ev(`card(${i % 4},1200,900,${Math.floor(i / 4)},'${ACC[i % 4]}','image/webp',.86)`); fs.writeFileSync(f + '.webp', Buffer.from(d.split(',')[1], 'base64'));
  if (process.argv.includes('--quick')) continue;
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f + '.webp', '-vf', 'scale=1024:768,vflip', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 });
  fs.writeFileSync(f + '.ktx2', await encodeToKTX2(new Uint8Array(fs.readFileSync(f + '.webp')), { isUASTC: false, qualityLevel: 235, generateMipmap: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, imageDecoder: async () => ({ width: 1024, height: 768, data: new Uint8Array(raw) }) }));
}
await b.close(); console.log('cards rendered');
