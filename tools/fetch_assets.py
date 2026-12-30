"""Download CC0 assets (Poly Haven, three.js RobotExpressive) and shrink them into public/."""
import io, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
out, raw = sys.argv[1], sys.argv[2]  # raw: sources that compose_textures.py turns into shipped maps
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'campus-game/1.0'}), timeout=60).read()
def files(k): return json.loads(get(f'https://api.polyhaven.com/files/{k}'))
def img(u): return Image.open(io.BytesIO(get(u)))
SURF = {'asphalt': ('asphalt_04', 1024), 'grass': ('leafy_grass', 1024), 'paver': ('concrete_pavers_03', 1024), 'forest': ('forest_leaves_02', 1024),
        'plaster': ('concrete_wall_008', 1024), 'metal': ('corrugated_iron', 512), 'bark': ('bark_brown_02', 512)}
def surf(item):
    name, (k, size) = item; f = files(k)
    dk = next(x for x in f if x.lower() in ('diffuse', 'diff', 'col_1', 'col1', 'color'))
    for tag, key in (('c', dk), ('n', 'nor_gl')):
        im = img(f[key]['1k']['jpg']['url']).convert('RGB').resize((size, size), Image.LANCZOS)
        if (name, tag) == ('forest', 'n'): continue
        im.save(f'{raw if name == "plaster" else out + "/tex"}/{name}_{tag}.webp', quality=78 if tag == 'c' else 84, method=6)
    return name, k
def leaf(item):
    name, k, part = item; f = files(k); keys = [x for x in f if part in x.lower()]
    dk = next(x for x in keys if 'diff' in x.lower()); ak = next((x for x in keys if 'alpha' in x.lower() or 'opacity' in x.lower()), None)
    c = img(f[dk]['1k']['jpg']['url']).convert('RGB'); a = None
    if ak: a = img(f[ak]['1k'].get('png', f[ak]['1k'].get('jpg'))['url']).convert('L')
    if a: c.putalpha(a.resize(c.size))
    c.save(f'{raw}/leaf_{name}.webp', quality=82, method=6); return name, keys, c.size
def sky(_):
    k = 'kloofendal_48d_partly_cloudy_puresky'; f = files(k)
    # the game reads sky.light: afterwards run tools/halve_hdr.ts and then tools/pack_sky.ts
    open(f'{out}/tex/sky.hdr', 'wb').write(get(f['hdri']['1k']['hdr']['url']))
    Image.MAX_IMAGE_PIXELS = None
    img(f['tonemapped']['url']).convert('RGB').resize((4096, 2048), Image.LANCZOS).save(f'{out}/tex/sky.webp', quality=82, method=6); return 'sky', list(f)
def robot(_):
    b = get('https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/RobotExpressive/RobotExpressive.glb'); open(f'{out}/robot.glb', 'wb').write(b); return 'robot', len(b)
jobs = [(surf, i) for i in SURF.items()] + [(leaf, x) for x in (('broad', 'island_tree_01', 'leaves'), ('fine', 'jacaranda_tree', 'leaves'), ('pine', 'pine_tree_01', 'twig'))] + [(sky, 0), (robot, 0)]
def run(j):
    try: return j[0](j[1])
    except Exception as e: return 'FAIL', j[1], repr(e)
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(run, jobs): print(r)
