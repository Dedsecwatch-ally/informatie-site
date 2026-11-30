// Static art for "What we do": the pre-exploded cutaway. Run `npm run preview` first.
import fs from 'node:fs'; import path from 'node:path'; import { open } from './cdp.mjs';
const out = path.resolve(import.meta.dirname, '../public/media'), b = await open({ w: 1100, h: 1000 }); await b.nav('http://localhost:4174/what-we-do.html?capture', 6000); const put = (n, d) => fs.writeFileSync(`${out}/what-${n}.webp`, Buffer.from(d.split(',')[1], 'base64'));
put('cutaway', await b.ev(`(()=>{__hold(true);const w=__what,st=__stage,r=st.renderer;st.dpr=1;st.resize();w.rise.v=1;w.drawer.fill(0);w.px=0;w.frame(1.1);w.pose(0,1,0,0);r.setRenderTarget(null);r.toneMapping=7;r.toneMappingExposure=.86;r.outputColorSpace='srgb';r.setClearColor(0,0);r.clear();r.render(w.scene,w.cam);return r.domElement.toDataURL('image/webp',.86)})()`));
await b.close(); console.log(b.logs.join('\n') || 'what-we-do art rendered');
