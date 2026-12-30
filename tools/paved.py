"""Reads off the painted ground, metre by metre, where it is paved: run after public/tex/ground.webp changes."""
import json, pathlib
from PIL import Image

root = pathlib.Path(__file__).parent.parent
px, pz, s = json.loads((root / 'shared/campus.json').read_text())['px']
im = Image.open(root / 'public/tex/ground.webp').convert('RGB')
X0, Z0, NX, NZ = -320, -400, 640, 740
runs, now, n = [], 0, 0
for j in range(NZ):
    for i in range(NX):
        u, v = round(px + (X0 + i + 0.5) / s), round(pz + (Z0 + j + 0.5) / s)
        r, g, _ = im.getpixel((u, v)) if 0 <= u < im.width and 0 <= v < im.height else (0, 0, 0)
        p = int(r >= 128 or g > 107)
        if p == now: n += 1
        else: runs.append(n); now, n = p, 1
runs.append(n)
(root / 'shared/paved.json').write_text(json.dumps({'x0': X0, 'z0': Z0, 'nx': NX, 'nz': NZ, 'runs': runs}, separators=(',', ':')) + '\n')
