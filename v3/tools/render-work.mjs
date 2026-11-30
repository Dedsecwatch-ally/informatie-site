// The still globe for the reduced-motion version of Our work. Run `npm run preview` first.
import fs from 'node:fs'; import path from 'node:path'; import { open } from './cdp.mjs';
const b = await open({ w: 1200, h: 1200 }); await b.nav('http://localhost:4174/our-work.html?capture', 7000);
const d = await b.ev(`(()=>{__hold(true);const g=__globe,st=__stage,r=st.renderer;st.dpr=1;st.resize();g.still();g.uT.value=1.3;g.pins.forEach(p=>{p.grow=1});g.pose();r.setRenderTarget(null);g.cam.aspect=1;g.cam.clearViewOffset();g.cam.updateProjectionMatrix();g.tone(true);r.setClearColor(0,0);r.clear();r.render(g.scene,g.cam);g.tone(false);return r.domElement.toDataURL('image/webp',.88)})()`);
fs.writeFileSync(path.resolve(import.meta.dirname, '../public/media/globe-still.webp'), Buffer.from(d.split(',')[1], 'base64')); await b.close(); console.log(b.logs.join('\n') || 'globe rendered');
