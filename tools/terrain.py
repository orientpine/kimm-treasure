"""Height field for the campus.

Copernicus GLO-30 (30 m, surface heights, includes trees and roofs) only says how the land lies in the large.
What a walker notices - road grades, building platforms, the stream cut, the bank under R2 - comes from the
levels below: metres above sea level read off GLO-30 on open road and lawn, then checked by eye against public
street views and photographs. The solver bends a smooth surface through all of it.
"""
import math, struct, zlib
import numpy as np
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import spsolve

SEA = 61.5  # metres above sea level at y = 0
FINE = dict(x0=-308.0, z0=-384.0, step=8/3, nx=229, nz=259)     # play area
COARSE = dict(x0=-900.0, z0=-1104.0, step=16.0, nx=126, nz=116)  # surroundings

# px: control points as (reference px, metres above sea level); the grade is smooth between them
ROAD_LEVELS = [  # same order as ROADS in build_campus.py, one level per listed centreline point
 [55.9, 56.6, 57.3, 57.9, 58.8, 59.3, 59.9, 60.5, 62.1, 62.5, 63.2, 63.5, 63.7, 63.9, 64.3, 64.6, 64.0],
 [58.8, 58.3, 57.6, 57.3, 57.0],
 [57.0, 57.0, 57.0], [57.0, 56.9, 56.8, 56.8],
 [57.5, 57.3, 57.2, 57.3, 57.4, 57.6, 57.9, 58.2], [57.5, 57.2, 57.1], [57.3, 57.0, 56.8], [56.8, 56.7, 56.7],
 [63.2, 62.7, 62.2], [61.6, 62.2, 62.8, 63.4], [64.3, 63.8, 63.4, 62.0, 61.2, 60.6, 60.3], [63.2, 63.6, 63.7],
 [62.0, 62.4], [64.0, 64.0, 63.7, 62.4, 61.6, 61.2, 61.0], [63.3, 62.4, 61.9], [63.8, 64.0],
 [63.2, 63.5, 64.6, 66.2, 67.6, 68.6, 69.4, 70.0, 69.6, 69.4],
 [59.6, 61.2, 66.9, 69.6, 72.0, 73.4, 74.0, 74.6, 75.0, 75.2, 75.4, 75.8, 76.2, 76.4],
 [58.9, 59.2, 61.6, 61.8], [61.2, 61.7, 61.8, 61.8, 60.6, 58.8, 58.2], [58.3, 57.8], [62.3, 62.0, 61.9], [74.6, 74.6], [57.0, 57.2, 58.2, 59.2],
]
CITY_LEVELS = [
 [55.0, 55.0, 54.8, 56.2, 57.2, 58.4, 59.4, 60.4, 60.8, 60.8], [54.6, 54.8, 55.4, 55.9, 57.0, 58.0, 58.0],
 [52.8, 54.2, 55.2, 55.9], [57.8, 58.2, 59.5, 62.5, 64.5, 66.5, 68.0, 67.0, 66.0],
]
PADS = {'R1': 62.4, 'R2': 61.8, 'S1': 62.0, 'S1-2': 61.6, 'S1-3': 62.6, 'S2': 63.4, 'S3': 62.8, 'S4': 62.2, 'S5': 63.7, 'S6': 63.5, 'S7': 62.8,
 'S8': 62.0, 'S8-1': 61.0, 'L1': 57.4, 'L2A': 57.0, 'L2B': 57.0, 'L2C': 56.9, 'L2D': 56.8, 'L3': 57.3, 'L4': 57.3, 'L5': 57.4, 'L5-1': 57.2, 'L5-2': 58.2,
 'L3-1': 58.4, 'R1-1': 68.0, 'R1-2': 69.6, 'R3': 74.8, 'R4': 76.4}
# open ground by eye: x, z, level
SPOTS = [(-188, 118, 57.0), (-175, 100, 56.9), (-150, 92, 57.4), (-140, 105, 58.0), (-215, 128, 56.0), (-200, 80, 56.0), (-228, 120, 55.6),
 (-86, 40, 58.9), (-110, 62, 58.7), (-70, 30, 59.0), (-60, 62, 59.9), (-40, 62, 61.6), (-30, 92, 62.3), (-44, 84, 62.2), (-50, 100, 61.6),
 (-96, 130, 61.6), (-80, 142, 61.8), (-62, 128, 62.0), (-150, 163, 61.4), (-128, 146, 61.0), (-172, 168, 59.4), (-190, 178, 57.6), (-176, 196, 58.6),
 (10, 120, 64.0), (40, 135, 65.0), (-20, 125, 63.4), (60, 160, 69.0), (20, 160, 67.5), (-6, 121, 64.8), (8, 118, 64.8), (28, 112, 64.6), (-22, 122, 63.6), (62, 262, 75.0), (100, 268, 76.0)]
# the stream that crosses the campus: x, z, bed level
STREAM = [(34, -262, 58.6), (18, -196, 57.6), (-14, -128, 56.5), (-42, -76, 55.9), (-66, -38, 55.4), (-92, -8, 55.0), (-124, 28, 54.7), (-148, 53, 54.5), (-170, 67, 54.4), (-196, 80, 54.2), (-222, 93, 53.9), (-252, 107, 53.6), (-292, 120, 53.2)]

# The autonomy test bed between S8-1 and the boulevard. Its own frame: s metres north-east along the yard, t metres towards the boulevard.
YARD = dict(o=(201.5, -324.4), u=(.8545, -.5195), level=61.1, mound=(7, 7.2))
def yard(s, t): (ox, oz), (a, b) = YARD['o'], YARD['u']; return (ox + a*s + b*t, oz + b*s - a*t)
def yard_frame(X, Z): (ox, oz), (a, b) = YARD['o'], YARD['u']; return (X-ox)*a + (Z-oz)*b, (X-ox)*b - (Z-oz)*a

def read_glo30(path, lat, lon):
    """Window of a Copernicus GLO-30 COG tile (N36 E127); returns a sampler of metres above sea level."""
    f = open(path, 'rb').read(); o, = struct.unpack('<I', f[4:8]); n, = struct.unpack('<H', f[o:o+2]); size = {1:1,2:1,3:2,4:4,5:8,12:8}; form = {3:'H',4:'I',12:'d'}; tag = {}
    for i in range(n):
        t, ty, ct, v = struct.unpack('<HHII', f[o+2+i*12:o+14+i*12]); L = size[ty]*ct
        if ty in form: tag[t] = struct.unpack(f'<{ct}{form[ty]}', f[o+10+i*12:o+10+i*12+L] if L <= 4 else f[v:v+L])
    assert tag[317][0] == 3 and tag[259][0] == 8, 'expects deflate with floating point predictor'
    tw, th, across = tag[322][0], tag[323][0], -(-tag[256][0]//tag[322][0])
    r0, r1, c0, c1 = int((37-lat[1])*3600), int((37-lat[0])*3600)+2, int((lon[0]-127)*3600), int((lon[1]-127)*3600)+2
    g = np.zeros((r1-r0, c1-c0), np.float32)
    for ty in range(r0//th, r1//th+1):
        for tx in range(c0//tw, c1//tw+1):
            k = ty*across+tx; d = np.frombuffer(zlib.decompress(f[tag[324][k]:tag[324][k]+tag[325][k]]), np.uint8).reshape(th, tw*4)
            d = np.cumsum(d, 1, dtype=np.uint8).reshape(th, 4, tw).transpose(0, 2, 1)[:, :, ::-1].copy().view('<f4')[..., 0]
            y0, x0, y1, x1 = max(r0, ty*th), max(c0, tx*tw), min(r1, ty*th+th), min(c1, tx*tw+tw)
            g[y0-r0:y1-r0, x0-c0:x1-c0] = d[y0-ty*th:y1-ty*th, x0-tx*tw:x1-tx*tw]
    # trees and roofs stand on the land: take the low side of each 90 m neighbourhood, then calm it
    low = nd.gaussian_filter(nd.percentile_filter(g, 25, 3), .8)
    return lambda la, lo: nd.map_coordinates(low, [(37-la)*3600-r0, (lo-127)*3600-c0], order=1, mode='nearest')

def axes(g): return np.meshgrid(g['x0'] + np.arange(g['nx'])*g['step'], g['z0'] + np.arange(g['nz'])*g['step'])

def solve(g, prior, w0, marks, bend):
    """Least squares: stay near the prior, pass through marks (level, weight per cell), bend as little as possible."""
    nz, nx = prior.shape; n = nz*nx; idx = np.arange(n).reshape(nz, nx)
    rows = []
    def second(a, b, c): m = a.size; r = np.arange(m); return sp.csr_matrix((np.r_[np.ones(m), -2*np.ones(m), np.ones(m)], (np.r_[r, r, r], np.r_[a.ravel(), b.ravel(), c.ravel()])), (m, n))
    A = sp.vstack([second(idx[:, :-2], idx[:, 1:-1], idx[:, 2:]), second(idx[:-2], idx[1:-1], idx[2:])])
    lev, w = marks
    M = bend*(A.T @ A) + sp.diags(w0.ravel() + w.ravel())
    return spsolve(M.tocsc(), (w0*prior + w*lev).ravel()).reshape(nz, nx)

def seg(X, Z, pts):
    """Distance to a polyline and the interpolated third value of its points."""
    D = np.full(X.shape, 1e9); V = np.zeros(X.shape)
    for a, b in zip(pts, pts[1:]):
        dx, dz = b[0]-a[0], b[1]-a[1]; t = np.clip(((X-a[0])*dx + (Z-a[1])*dz)/(dx*dx+dz*dz+1e-9), 0, 1)
        d = np.hypot(X-a[0]-dx*t, Z-a[1]-dz*t); k = d < D; D[k] = d[k]; V[k] = (a[2] + (b[2]-a[2])*t)[k]
    return D, V

def inside(X, Z, poly):
    r = np.zeros(X.shape, bool)
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        with np.errstate(divide='ignore', invalid='ignore'): r ^= ((az > Z) != (bz > Z)) & (X < (bx-ax)*(Z-az)/(bz-az) + ax)
    return r

def smooth3(pts, it=2):
    for _ in range(it):
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]): q += [tuple(.75*u+.25*v for u, v in zip(a, b)), tuple(.25*u+.75*v for u, v in zip(a, b))]
        pts = q + [pts[-1]]
    return pts

def build(glo, latlon, roads, city, buildings, neighbours):
    """roads, city: (width m, points in metres). Returns the two grids with heights in metres above y = 0."""
    out = []
    for g in (COARSE, FINE):
        X, Z = axes(g); fine = g is FINE
        prior = glo(*latlon(X, Z)); lev = np.zeros(X.shape); w = np.zeros(X.shape)
        def mark(sel, v, k):
            v = np.broadcast_to(v, X.shape); more = sel & (k >= w); lev[more] = v[more]; w[more] = k
        for lines, levels in ((roads, ROAD_LEVELS), (city, CITY_LEVELS)):
            for (wd, pts), L in zip(lines, levels, strict=True):
                D, V = seg(X, Z, smooth3([(p[0], p[1], l) for p, l in zip(pts, L, strict=True)])); mark(D < wd/2 + 2.2 + (0 if fine else 8), V, 3)
        for x, z, l in SPOTS: mark(np.hypot(X-x, Z-z) < (5 if fine else 10), l, .5)
        D, V = seg(X, Z, STREAM)
        if fine:
            road = np.full(X.shape, 1e9)
            for wd, pts in roads + city: road = np.minimum(road, seg(X, Z, [(p[0], p[1], 0) for p in pts])[0] - wd/2)
            mark((D < 3) & (road > 3.5), V, 4)
        for b in buildings:
            if b['code'] in PADS: mark(inside(X, Z, b['poly']) | (seg(X, Z, [(*p, 0) for p in b['poly'] + b['poly'][:1]])[0] < 2.8), PADS[b['code']], 6)
        s, t = yard_frame(X, Z); mark((s > -40) & (s < 54) & (t > -9) & (t < 16) & ((s > -4) | (t < 1)), YARD['level'], 5)
        if fine:  # the fine patch continues the coarse one without a crack
            C, (cx, cz) = out[0], (COARSE['x0'], COARSE['z0'])
            edge = nd.map_coordinates(C, [(Z-cz)/16, (X-cx)/16], order=1, mode='nearest'); prior = np.where(w > 0, prior, .5*prior + .5*edge)
            rim = np.zeros(X.shape, bool); rim[[0, -1]] = True; rim[:, [0, -1]] = True; mark(rim, edge, 1e4)
        w0 = np.full(X.shape, .004 if fine else .05); h = solve(g, prior, w0, (lev, w), .35 if fine else .1)
        if fine: h[rim] = edge[rim]; ms, mt = YARD['mound']; h += 1.9*np.exp(-((s-ms)/4)**4 - ((t-mt)/5.2)**4)
        out.append(h)
    return [dict(**g, data=np.round((h - SEA)*100).astype(int)) for g, h in zip((COARSE, FINE), out)]
