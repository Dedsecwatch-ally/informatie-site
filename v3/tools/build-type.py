# Outlines of Inter for the 3D words in the cinematic, as a three.js typeface.
# pip install fonttools brotli skia-pathops; run from v3/. Writes src/gl/type.json.
import json
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.pens.basePen import BasePen
SRC = 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'

class Pen(BasePen):
    def __init__(self, gs): super().__init__(gs); self.o = []
    def n(self, *p): return [str(round(v)) for q in p for v in q]
    def _moveTo(self, p): self.o += ['m', *self.n(p)]; self.start = p
    def _lineTo(self, p): self.o += ['l', *self.n(p)]
    def _qCurveToOne(self, c, p): self.o += ['q', *self.n(p, c)]
    def _curveToOne(self, a, b, p): self.o += ['b', *self.n(p, a, b)]
    def _closePath(self): self.o += ['l', *self.n(self.start)]

def face(wght, chars):
    f = instantiateVariableFont(TTFont(SRC), {'wght': wght}); cm = f.getBestCmap(); names = [cm[ord(c)] for c in chars]; removeOverlaps(f, [n for n in names if n != 'space']); gs, out = f.getGlyphSet(), {}
    for c, n in zip(chars, names):
        p = Pen(gs); gs[n].draw(p); out[c] = {'ha': gs[n].width, 'o': ' '.join(p.o)}
    h = f['head']; return {'glyphs': out, 'resolution': h.unitsPerEm, 'boundingBox': {'yMin': h.yMin, 'yMax': h.yMax}, 'underlineThickness': 0, 'capHeight': f['OS/2'].sCapHeight}

json.dump({'word': face(600, 'BEYOND'), 'line': face(500, ' .ABCDEFGHIJKLMNOPQRSTUVWXYZ')}, open('src/gl/type.json', 'w'), separators=(',', ':'))
