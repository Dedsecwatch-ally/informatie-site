# INFORMATIE v3

    npm install
    npm run dev
    npm run build && npm run preview     # http://localhost:4174

## Deploy (Vercel)

Settings are in `vercel.json`; nothing to configure and no environment variables.

- Command line, from this folder: `vercel` (preview), then `vercel --prod`.
- From Git: import the repository. If `v3` is a subfolder of it, set Root Directory to `v3`.

## Notes

- Pages: `index`, `who-we-are`, `what-we-do`, `our-work`, `contact`. Shared parts in `partials/`.
- `src/main.js`: scroll choreography in the DOM. `BEAT` and `CH` in `src/gl/cine.js` time the cinematic (`CH` is mirrored in main.js).
- `src/gl/`: `hero` (Rapier physics), `page` (cloth, ribbons, cards), `cine` (pinned sequence), `lens` (the treatment around the beam on Who we are), `window` (the framed view that opens into it), `earth` (its horizon), `word` (its 3D words; outlines in `type.json` from `tools/build-type.py`), `who`, `surveyor`, `field` (contact page shapes, 2D canvas), `stage` (renderer and post).
- What we do, "Areas of expertise": `partials/expertise.html` (copy), `src/ui/deck.js` (scroll, links), `src/gl/deck.js` (cards, ribbon, dots); `leave()` in `src/gl/what.js` turns the cutaway's strata into the deck. After changing card copy: `node tools/render-deck.mjs` (needs a server, Chrome, ffmpeg).
- Our work: `src/ui/work.js` (counter, pins) and `src/gl/globe.js`; `src/gl/helder.js` holds the planet's terrain, pin positions and camera. A project's discipline is `data-disc` on its card in `partials/cards-work.html`; the pins read from there.
- Reel: `src/gl/reel.js` (ReelShader) draws a 10 second loop live onto the reel card, and full screen on Play until a `<video>` is put in the `.player` dialog. `npm run dev`, then `/?export` adds a button that saves the loop as an MP4 (`src/gl/reel-export.js`, never in the build).
- `?static` shows the reduced-motion / no-WebGL version.
- Asset scripts: `npm run work` (planet texture, featured image), `node tools/render-work.mjs` (still globe, needs preview), `npm run models` (surveyor GLB, portraits), `npm run media` (placeholder images, reel; Chrome + ffmpeg), `node tools/ktx2.mjs`, `node tools/render-reel.mjs` (reel still, needs preview), `npm run stills` (needs preview running).
