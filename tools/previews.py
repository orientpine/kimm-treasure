"""Small stand-ins for every texture, shown until the full ones have arrived: python3 tools/previews.py public/tex"""
import glob, os, sys
from PIL import Image
T = sys.argv[1]
os.makedirs(f'{T}/small', exist_ok=True)
for f in sorted(glob.glob(f'{T}/*.webp')):
    name = os.path.basename(f)
    if name == 'ground.webp': continue  # the lawn is planted from its exact pixels
    im = Image.open(f)
    side = {'foliage.webp': 512, 'sky.webp': 2048}.get(name, 128 if name.endswith('_n.webp') else 256)
    im.resize((side, side * im.height // im.width), Image.LANCZOS).save(f'{T}/small/{name}', quality=60, method=6, exact=True)
