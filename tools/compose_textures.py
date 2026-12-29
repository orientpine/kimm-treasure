"""Compose foliage clusters and wall-panel maps from the CC0 textures fetched by fetch_assets.py."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from scipy import ndimage as nd
T, RAW = sys.argv[1] + '/tex', sys.argv[2]
rng = np.random.default_rng(4)
def sprites(name, boxes):
    im = Image.open(f'{RAW}/leaf_{name}.webp').convert('RGBA'); r = []
    for b in boxes:
        c = im.crop(b); a = np.asarray(c)[..., 3] > 128
        lab, n = nd.label(a); big = lab == (1 + np.argmax(nd.sum(a, lab, range(1, n+1))))
        arr = np.asarray(c).copy(); arr[..., 3] = np.where(nd.binary_dilation(big), arr[..., 3], 0); r.append(Image.fromarray(arr).crop(Image.fromarray(big).getbbox()))
    return r
def put(dst, s, x, y, ang, h, br, tint=(1, 1, 1)):
    w = max(2, int(s.width*h/s.height)); t = s.resize((w, int(h)), Image.LANCZOS)
    a = np.asarray(t).astype(np.float32); a[..., :3] = np.clip(a[..., :3]*br*np.array(tint), 0, 255); t = Image.fromarray(a.astype(np.uint8)).rotate(ang, expand=True, resample=Image.BICUBIC)
    dst.alpha_composite(t, (max(0, int(x-t.width/2)), max(0, int(y-t.height/2))))
N = 1024
def fit(c):
    m = Image.new('L', (N, N)); ImageDraw.Draw(m).rectangle([3, 3, N-4, N-4], fill=255)
    a = np.asarray(c).copy(); a[..., 3] = np.minimum(a[..., 3], np.asarray(m)); return Image.fromarray(a)
broad = sprites('broad', [(0,0,150,410),(155,0,350,410),(360,20,490,430),(520,30,670,390),(0,620,190,1000),(210,580,370,1024),(410,610,580,1024)])
fine = sprites('fine', [(160,40,1024,490),(0,320,440,720),(260,600,1024,1024)])
pine = sprites('pine', [(30,30,230,460),(660,330,970,530)])
def cluster(kind):
    c = Image.new('RGBA', (N, N))
    if kind in (0, 1):
        for i in range(1500 if kind == 0 else 1200):
            f = i/1500; r = 440*math.sqrt(rng.random())*(.8+.2*math.sin(i*2.4)**2); a = rng.random()*2*math.pi
            put(c, broad[rng.integers(len(broad))], 512+r*math.cos(a), 512+r*math.sin(a)*.92, math.degrees(-a)+90+rng.normal(0, 45), rng.uniform(42, 68), .45+.75*f+rng.normal(0, .06), (.9,1.12,.75) if kind == 0 else (1.05,1.18,.7))
    elif kind == 2:
        f0 = [fine[0].rotate(90, expand=True), fine[1].rotate(90, expand=True), fine[2].rotate(-90, expand=True)]
        for i in range(120):
            f = i/120; a = rng.uniform(-165, 165); r = rng.uniform(20, 370)
            put(c, f0[rng.integers(3)], 512+r*math.sin(math.radians(a)), 530-r*math.cos(math.radians(a))*.85, -a, rng.uniform(170, 250), .5+.7*f, (.95,1.15,.8))
    else:
        p0 = [pine[0], pine[1].rotate(60, expand=True)]
        for i in range(230):
            f = i/230; a = rng.uniform(-180, 180); r = rng.uniform(10, 400)
            put(c, p0[rng.integers(2)], 512+r*math.sin(math.radians(a)), 520-r*math.cos(math.radians(a))*.9, -a+rng.normal(0, 25), rng.uniform(110, 160), .75+.95*f, (.88,1.22,.86))
    return fit(c)
atlas = Image.new('RGBA', (N*2, N*2))
for k in range(4): atlas.paste(cluster(k), ((k % 2)*N, (k//2)*N))
a = np.asarray(atlas).astype(np.float32); al = a[..., 3:]/255
col = a[..., :3]*al; w = al.copy()
for s in (2, 6, 20): col += nd.gaussian_filter(a[..., :3]*al, (s, s, 0))*1e-2; w += nd.gaussian_filter(al, (s, s, 0))*1e-2
a[..., :3] = col/np.maximum(w, 1e-5)
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{T}/foliage.webp', quality=72, method=6, exact=True)

pl = np.asarray(Image.open(f'{RAW}/plaster_c.webp').convert('L').resize((1024, 1024))).astype(np.float32)
pl = (pl-nd.gaussian_filter(pl, 90, mode='wrap'))
def panels(name, nx, ny, joint, var, grain):
    S = 1024; h = np.ones((S, S), np.float32); shade = np.zeros((S, S), np.float32)
    for j in range(ny):
        for i in range(nx):
            y0, y1, x0, x1 = j*S//ny, (j+1)*S//ny, i*S//nx, (i+1)*S//nx
            shade[y0:y1, x0:x1] = rng.normal(0, var); h[y0:y0+joint] = 0; h[:, x0:x0+joint] = 0
    speck = nd.gaussian_filter(rng.normal(0, 1, (S, S)), .8, mode='wrap')*grain
    c = np.clip(222+shade+pl*.7+speck, 0, 255)*(.62+.38*nd.gaussian_filter(h, 1, mode='wrap'))
    Image.fromarray(np.stack([c, c*.992, c*.972], 2).clip(0, 255).astype(np.uint8)).save(f'{T}/{name}_c.webp', quality=80, method=6)
    hh = nd.gaussian_filter(h, 1.6, mode='wrap')*5+pl*.02+speck*.03
    gx, gy = np.roll(hh, -1, 1)-np.roll(hh, 1, 1), np.roll(hh, -1, 0)-np.roll(hh, 1, 0)
    n = np.stack([-gx, gy, np.ones_like(hh)*1.6], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n*.5+.5)*255).astype(np.uint8)).save(f'{T}/{name}_n.webp', quality=88, method=6)
panels('tile', 4, 8, 5, 5, 9)
panels('render', 1, 1, 0, 0, 4)
sky = np.asarray(Image.open(f'{T}/sky.webp').convert('L')).astype(np.float32)
y, x = np.unravel_index(np.argmax(nd.gaussian_filter(sky, 12)), sky.shape); print('sun u', x/sky.shape[1], 'elev', 90-180*y/sky.shape[0])
