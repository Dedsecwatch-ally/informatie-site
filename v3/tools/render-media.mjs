// Placeholder project images and reel. Needs Chrome and ffmpeg.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { open } from './cdp.mjs';
const out = path.resolve(import.meta.dirname, '../public/media'), b = await open();
await b.nav('file://' + path.resolve(import.meta.dirname, 'gen.html'), 1500);
const save = async (f, ...a) => fs.writeFileSync(f, Buffer.from((await b.ev(`render(${a.map((x) => JSON.stringify(x)).join(',')})`)).split(',')[1], 'base64'));
for (let i = 0; i < 12; i++) await save(`${out}/work-${String(i + 1).padStart(2, '0')}.webp`, i % 4, 1200, 900, 0, 'image/webp', 0.8, Math.floor(i / 4));
await save(`${out}/reel.webp`, 4, 1600, 900, 0, 'image/webp', 0.8);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-')), N = 240;
for (let i = 0; i < N; i++) await save(`${tmp}/${String(i).padStart(4, '0')}.jpg`, 4, 1280, 720, i / 24, 'image/jpeg', 0.92);
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '24', '-i', `${tmp}/%04d.jpg`, '-f', 'lavfi', '-i', 'anoisesrc=color=brown:amplitude=0.12:duration=10', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=10', '-filter_complex', '[1]lowpass=f=500[n];[2]volume=0.12[s];[n][s]amix=inputs=2,afade=t=in:d=1.5,afade=t=out:st=8.5:d=1.5[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-crf', '27', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', `${out}/reel.mp4`]);
console.log(b.logs.join('\n') || 'media rendered');
