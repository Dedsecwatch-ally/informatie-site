// Stills for the reduced-motion version, rendered from the live scenes. Run `npm run preview` first.
import fs from 'node:fs'; import path from 'node:path'; import { open } from './cdp.mjs';
const base = 'http://localhost:4174', out = path.resolve(import.meta.dirname, '../public/media'), b = await open({ w: 1600, h: 900 });
const save = async (n, js) => { const d = await b.ev(`(async()=>{${js};return __stage.renderer.domElement.toDataURL('image/webp',.8)})()`); fs.writeFileSync(`${out}/still-${n}.webp`, Buffer.from(d.split(',')[1], 'base64')); };
await b.size(1100, 900); // the hero card is 16:9 at this size, so the pile gets the right number of pieces
await b.nav(base + '/index.html?capture', 10000); await b.size(1600, 900); await new Promise((r) => setTimeout(r, 1500));
await b.ev("(async()=>{await __loadCine();__hold(true)})()");
await save('hero', "const {hero,page}=__get();hero.resize(16/9,1600,900);hero.pointer(null);for(let i=0;i<260;i++)hero.update(.03,0);hero.render();const s=__stage,m=s.mk('varying vec2 vUv;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,vUv);}',{t:{value:hero.out.texture}});s.blit(m)");
for (const [i, p] of [0.02, 0.33, 0.44, 0.545, 0.65, 0.78, 0.898, 0.99].entries()) await save('cine-' + i, `const {cin}=__get();cin.ptr.set(0,0);__stage.time=8;for(let i=0;i<30;i++)cin.render(${p},.05)`);
await save('window', `const {cin}=__get();cin.ptr.set(0,0);__stage.time=8;for(let i=0;i<30;i++)cin.render(0,.05,{open:0,earth:1})`);
await b.nav(base + '/who-we-are.html?capture', 6000); await b.ev('__hold(true)');
for (const [n, s] of [['who-galaxy', 0], ['who-planet', 2.55]]) await save(n, `const {who}=__get();for(let i=0;i<150;i++){__stage.time+=.05;who.voyage.render({v:${s},out:0,spark:0,lit:.5,sw:{x:0,y:0,w:1}},.05,false)}`);
for (let i = 0; i < 4; i++) await save('person-' + (i + 1), `const {who}=__get();who.show(${i});for(let i=0;i<70;i++){__stage.time+=.05;who.render({v:6,team:1},.05)}`);
await b.close(); console.log(b.logs.join('\n') || 'stills rendered');
