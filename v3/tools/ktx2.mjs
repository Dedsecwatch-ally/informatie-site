// Compress the card images to KTX2 (ETC1S). Needs ffmpeg for decoding.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { encodeToKTX2 } from 'ktx2-encoder';
const d = path.resolve(import.meta.dirname, '../public/media');
for (const f of fs.readdirSync(d).filter((x) => /^work-\d+\.webp$/.test(x))) {
  const W = 1024, H = 768, raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `${d}/${f}`, '-vf', `scale=${W}:${H},vflip`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 });
  const k = await encodeToKTX2(new Uint8Array(fs.readFileSync(`${d}/${f}`)), { isUASTC: false, qualityLevel: 190, generateMipmap: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, imageDecoder: async () => ({ width: W, height: H, data: new Uint8Array(raw) }) });
  fs.writeFileSync(`${d}/${f.replace('webp', 'ktx2')}`, k); console.log(f, (k.length / 1024) | 0, 'KB');
}
