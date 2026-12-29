"""Build shared/campus.json and public/tex/ground.webp from public map data.

Inputs (not committed): osm.json (Overpass), sat.png (z18 reference mosaic), dem.png (terrarium z14).
Everything below is traced in reference-mosaic pixels and converted to metres:
x = east, z = south, origin = 36.3970N 127.3588E, 1 px = 0.4807 m.
Building names follow the site plan KIMM publishes at https://www.kimm.re.kr/daejeon
"""
import json, math, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

ref, out = sys.argv[1], sys.argv[2]
Z, TX, TY = 18, 223809, 102578
S = 0.48073
OX, OY = 729.0789, 1016.4789
N = 2 ** Z
rng = np.random.default_rng(156)

def geo(p, dx=0, dy=0):
    return (((p['lon'] + 180) / 360 * N - TX) * 256 + dx,
            ((1 - math.asinh(math.tan(math.radians(p['lat']))) / math.pi) / 2 * N - TY) * 256 + dy)
def m(p):
    return [round((p[0] - OX) * S, 2), round((p[1] - OY) * S, 2)]

osm = {e['id']: e for e in json.load(open(f'{ref}/osm.json'))['elements'] if e['type'] == 'way'}
# OSM outlines were drawn on imagery with another offset; this shift lines the walls up with the roads.
def foot(i):
    pts = [geo(p, -17, -5) for p in osm[i]['geometry']]
    return pts[:-1] if pts[0] == pts[-1] else pts

def clip(poly, a, b, keep_left):
    side = lambda p: ((b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0])) * (-1 if keep_left else 1)
    res = []
    for i, p in enumerate(poly):
        q = poly[(i+1) % len(poly)]; sp, sq = side(p), side(q)
        if sp >= 0: res.append(p)
        if sp * sq < 0:
            t = sp / (sp - sq); res.append((p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t))
    return res

F = foot
s67 = F(938471621)
cut = ((960, 676), (1150, 627))
# code, old name, outline, height m, storeys, wall style, roof, entrance px
B = [
 ('R1','1동',F(474323840),17,4,'stone','white',(690,1186)),
 ('R2','13동',F(474323839),19,5,'stone','white',(556,1300)),
 ('','R2 별관',F(938471586),9,2,'dark','dark',None),
 ('S1','2동',F(938471606),15,4,'panel','beige',(752,1012)),
 ('S1-2','실험2',F(938471608),8,2,'metal','blue',(716,893)),
 ('S1-3','실험3',F(938471612),7,2,'metal','green',(796,948)),
 ('S2','3동',F(938471609),14,4,'panel','beige',(1006,872)),
 ('S3','4동',F(938471611),13,3,'panel','olive',(870,848)),
 ('S4','12동',F(938471613),14,4,'panel','blue',(872,722)),
 ('S5','5동',F(938471619),13,3,'panel','olive',(1100,836)),
 ('S6','6동',clip(s67,*cut,False),14,4,'panel','beige',(1090,724)),
 ('S7','7동',clip(s67,*cut,True),14,4,'panel','beige',(1040,582)),
 ('S8','8동',F(938471624),12,3,'panel','mint',(1008,572)),
 ('S8-1','실험8',F(938471623),11,2,'metal','white',(1106,470)),
 ('','실험시설',F(938471622),9,2,'metal','olive',None),
 ('L1','11동',F(938471597),14,4,'panel','teal',(318,1158)),
 ('L2A','14A동',F(474323835),25,6,'slab','solar',(238,984)),
 ('L2B','14B동',F(938471596),18,4,'slab','solar',(268,944)),
 ('L2C','14C동',F(474323836),18,4,'slab','solar',(326,930)),
 ('L2D','14D동',F(938471592),14,3,'slab','white',(428,846)),
 ('L3','16동',F(938471599),9,2,'panel','teal',(334,1010)),
 ('L4','9동',F(938471600),13,3,'metal','dark',(584,858)),
 ('L5','15동',F(938471601),15,4,'panel','solar',(628,848)),
 ('L5-1','실험9',F(938471615),8,2,'metal','white',(640,712)),
 ('L5-2','실험5',F(938471617),6,1,'metal','blue',(708,652)),
 ('','실험동',F(938471614),7,1,'metal','white',None),
 ('L3-1','실험4',[(486,1080),(560,1002),(574,1016),(502,1094)],5,1,'metal','blue',(528,1098)),
 ('R1-1','COP10',F(938471636),7,2,'metal','sky',(934,1254)),
 ('R1-2','실험6',F(938471635),11,2,'metal','white',(1104,1262)),
 ('R3','2기숙사',F(938471644),13,4,'dorm','white',(858,1500)),
 ('R4','1기숙사',F(938471643),16,5,'dorm','beige',(972,1500)),
]
# neighbours outside the play area: shapes only, no names
NEIGH = [(938471602,17,3,'metal','gray'),(938471603,9,2,'metal','white'),(938471605,11,2,'metal','olive'),
 (938471634,12,3,'metal','olive'),(938471627,9,3,'panel','white'),(938471628,5,1,'metal','gray'),(938471629,14,4,'panel','beige'),
 (938721544,9,3,'panel','gray'),(937111673,8,2,'metal','gray'),(937111676,6,1,'metal','sky'),(575248325,9,2,'metal','blue'),
 (937286180,12,3,'metal','white'),(937286181,12,3,'metal','white'),(937063333,9,2,'metal','gray'),(575244787,9,2,'metal','white'),(937063334,9,2,'metal','gray')]

ROADS = [ # width m, kind, centreline
 (9,'main',[(236,1360),(300,1337),(370,1313),(430,1287),(500,1240),(580,1190),(612,1162),(650,1127),(735,1072),(763,1057),(822,1022),(900,980),(1000,936),(1050,917),(1100,908),(1200,902),(1240,894)]),
 (10,'main',[(500,1240),(465,1190),(400,1102),(355,1045),(306,985)]),
 (6,'lane',[(306,985),(290,957),(272,951)]),
 (6,'lane',[(306,985),(326,950),(318,915),(296,872)]),
 (6,'lane',[(400,1098),(446,1050),(474,988),(580,868),(640,832),(676,785),(700,735),(716,690)]),
 (5,'lane',[(400,1098),(345,1145),(290,1180)]),
 (7,'lane',[(580,868),(545,826),(508,792)]),
 (5,'lane',[(508,792),(482,748),(452,762)]),
 (8,'main',[(822,1022),(800,960),(775,884)]),
 (7,'lane',[(702,908),(775,884),(860,852),(1008,798)]),
 (8,'main',[(1050,917),(1020,830),(1000,768),(938,608),(910,540),(870,480),(853,452)]),
 (7,'lane',[(991,742),(1090,721),(1190,702)]),
 (7,'lane',[(938,608),(1130,552)]),
 (8,'main',[(1240,894),(1215,800),(1190,705),(1130,552),(1100,455),(1076,380),(1070,330)]),
 (6,'lane',[(974,694),(862,722),(800,742)]),
 (6,'lane',[(1090,838),(1215,802)]),
 (7,'main',[(822,1022),(850,1070),(888,1128),(922,1166),(910,1210),(906,1250),(922,1288),(1000,1298),(1080,1276),(1112,1268)]),
 (6,'main',[(580,1190),(622,1242),(700,1330),(730,1392),(752,1440),(780,1464),(815,1466),(850,1440),(890,1400),(915,1386),(950,1396),(990,1430),(1008,1460),(1012,1490)]),
 (5,'lane',[(505,1240),(520,1300)]),
 (5,'lane',[(622,1242),(640,1300),(655,1330),(664,1372),(600,1412),(480,1470),(440,1484)]),
 (5,'lane',[(465,1190),(490,1160)]),
 (5,'lane',[(790,955),(770,1000),(768,1036)]),
 (5,'lane',[(850,1440),(836,1466)]),
]
CITY = [ # surrounding public roads
 (24,[(-160,1080),(60,952),(200,860),(400,736),(620,590),(850,440),(1000,360),(1200,236),(1420,40),(1500,-60)]),
 (20,[(80,950),(100,1010),(150,1180),(228,1365),(285,1510),(392,1800),(430,1900)]),
 (12,[(-160,1462),(0,1428),(110,1398),(228,1365)]),
 (22,[(-160,830),(0,755),(150,684),(300,592),(480,455),(640,325),(780,205),(1010,25),(1100,-60)]),
]
PARK = [ # polygon, car rows (x1,y1,x2,y2)
 ([(468,1140),(588,1052),(620,1110),(512,1176)],[(478,1138,540,1092),(500,1150,592,1084),(512,1164,606,1108),(505,1152,596,1090)]),
 ([(606,1318),(648,1322),(672,1366),(612,1402)],[(612,1330,644,1326),(616,1348,652,1340),(620,1378,656,1362)]),
 ([(366,1456),(424,1436),(452,1474),(396,1508)],[(374,1460,424,1442),(384,1480,434,1462),(398,1504,446,1480)]),
 ([(440,1470),(590,1398),(600,1418),(452,1492)],[(456,1484,592,1420)]),
 ([(728,1008),(812,998),(808,1020),(736,1038)],[(770,1010,806,1003)]),
 ([(1076,826),(1156,802),(1164,838),(1082,862)],[(1080,846,1150,828)]),
 ([(136,966),(152,960),(212,1052),(192,1064)],[(146,978,196,1056)]),
 ([(294,884),(310,876),(346,934),(328,944)],[(302,888,330,934)]),
 ([(638,800),(690,730),(712,744),(660,820)],[(668,806,704,752)]),
 ([(846,716),(972,696),(980,724),(850,748)],[(852,724,960,702)]),
 ([(1104,712),(1164,694),(1168,706),(1108,726)],[(1110,718,1160,703)]),
 ([(952,572),(1000,562),(1002,584),(956,592)],[(960,580,996,570)]),
 ([(474,742),(520,716),(560,690),(576,712),(498,772)],[(484,748,560,700)]),
 ([(792,924),(836,918),(838,948),(796,956)],[(798,942,834,934)]),
 ([(790,1484),(840,1470),(850,1512),(800,1524)],[(798,1500,832,1488)]),
 ([(890,1412),(940,1406),(946,1432),(898,1444)],[(898,1430,936,1420)]),
]
PLAZA = [[(490,1292),(588,1232),(620,1290),(602,1322),(560,1328),(512,1334)],
 [(228,972),(262,940),(300,944),(302,980),(262,1022),(246,1012)],
 [(628,1180),(690,1158),(712,1200),(690,1262),(640,1236)]]
LAWN = [[(700,1280),(800,1250),(856,1270),(840,1330),(740,1350)],[(1000,1306),(1080,1286),(1120,1300),(1000,1322)]]
ISLAND = [((668,1224),17),((265,977),14)]
TRACK = [(1012,372),(975,408),(935,448),(890,520),(862,565),(800,662),(740,760),(690,846),(645,935),(600,1010),(560,1068),(505,1142),(455,1202),(410,1244),(370,1268),(330,1272),(290,1260),(250,1230),(224,1186),(210,1135),(214,1090),(234,1052),(270,1018),(320,970),(420,872),(510,786),(620,680),(720,590),(800,522),(846,484)]
STATION = [(612,992),(570,1056)]
BOUND = [(228,1356),(206,1290),(176,1210),(140,1110),(132,1010),(116,955),(220,878),(360,790),(500,700),(640,610),(760,524),(838,470),(866,462),(900,462),(980,398),(1050,330),(1088,318),(1190,306),(1262,400),(1200,512),(1212,560),(1246,590),(1330,684),(1216,716),(1254,890),(1180,914),(1060,932),(930,990),(850,1030),(906,1110),(944,1160),(950,1192),(1070,1190),(1220,1190),(1244,1290),(1120,1316),(1000,1322),(1010,1370),(1080,1440),(1090,1500),(1064,1600),(980,1624),(780,1590),(772,1500),(716,1400),(690,1390),(560,1450),(350,1580),(300,1480),(250,1390)]
SPAWN = (262,1348)

W = H = 1792
sat = np.asarray(Image.open(f'{ref}/sat.png').convert('RGB')).astype(np.float32)
SS = 2
def mask(draw_fn, blur=0):
    im = Image.new('L', (W*SS, H*SS)); draw_fn(ImageDraw.Draw(im))
    im = im.resize((W, H), Image.BOX)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur)) if blur else im).astype(np.float32) / 255
sc = lambda pts: [(p[0]*SS, p[1]*SS) for p in pts]
def smooth(pts, it=3):
    for _ in range(it):
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            q += [(a[0]*.75+b[0]*.25, a[1]*.75+b[1]*.25), (a[0]*.25+b[0]*.75, a[1]*.25+b[1]*.75)]
        pts = q + [pts[-1]]
    return pts
def band(lines):
    """Exact distance to each centreline, stored so that 0.5 is the road edge and one metre is 0.4."""
    v = np.zeros((H, W), np.float32)
    for w, pts in lines:
        for a, b in zip(pts, pts[1:]):
            r = (w/2 + 1.5)/S; x0, x1 = int(max(0, min(a[0], b[0])-r)), int(min(W, max(a[0], b[0])+r+2)); y0, y1 = int(max(0, min(a[1], b[1])-r)), int(min(H, max(a[1], b[1])+r+2))
            if x0 >= x1 or y0 >= y1: continue
            yy, xx = np.mgrid[y0:y1, x0:x1] + .5; dx, dy = b[0]-a[0], b[1]-a[1]
            t = np.clip(((xx-a[0])*dx + (yy-a[1])*dy)/(dx*dx + dy*dy + 1e-9), 0, 1)
            d = np.hypot(xx-a[0]-dx*t, yy-a[1]-dy*t)*S
            v[y0:y1, x0:x1] = np.maximum(v[y0:y1, x0:x1], np.clip(.5 + (w/2 - d)*.4, 0, 1))
    return v
def stroke(d, pts, w):
    d.line(sc(pts), fill=255, width=max(1, round(w/S*SS)), joint='curve')
    r = w/S*SS/2
    for p in sc(pts): d.ellipse([p[0]-r, p[1]-r, p[0]+r, p[1]+r], fill=255)

roads = [(w, k, smooth(p)) for w, k, p in ROADS]
city = [(w, smooth(p)) for w, p in CITY]
bpoly = lambda d: [d.polygon(sc(b[2]), fill=255) for b in B] + [d.polygon(sc(F(n[0])), fill=255) for n in NEIGH]
bm = mask(bpoly)
road_m = band([(w, p) for w, _, p in roads] + city)
park_m = mask(lambda d: [d.polygon(sc(p), fill=255) for p, _ in PARK], 1.3)
plaza_m = mask(lambda d: [d.polygon(sc(p), fill=255) for p in PLAZA])
kerb = band([(w + 3.6, p) for w, k, p in roads if k == 'main'] + [(w + 5, p) for w, p in city[:3]])
lawn = mask(lambda d: [d.polygon(sc(p), fill=255) for p in LAWN] + [d.ellipse([(c[0]-r)*SS, (c[1]-r)*SS, (c[0]+r)*SS, (c[1]+r)*SS], fill=255) for c, r in ISLAND])
# grey, unsaturated ground that is neither road nor roof: yards and aprons
sm = nd.uniform_filter(sat, (5, 5, 1)); mx, mn = sm.max(2), sm.min(2); lum = sm.mean(2)
grey = ((mx - mn) < 26) & (lum > 78)
grey = nd.binary_opening(grey, iterations=2); grey = nd.binary_closing(grey, iterations=3)
grey &= nd.binary_dilation(bm > .3, iterations=34)
apron = nd.binary_dilation(bm > .5, iterations=5)
green = (sm[..., 1] > sm[..., 0] + 2) & (sm[..., 1] > sm[..., 2] + 8)
tree = green & (lum < 84)
tree = nd.binary_opening(tree, iterations=1)
R = np.clip(np.maximum(road_m, park_m), 0, 1) * (1 - lawn)
G = np.clip(np.maximum.reduce([plaza_m, kerb, nd.gaussian_filter((grey | apron).astype(np.float32), 1.2)]), 0, 1) * (1 - lawn)
hard = np.maximum(R, G) > .45
FB = nd.gaussian_filter((nd.uniform_filter(tree.astype(np.float32), 25) > .5).astype(np.float32), 3) * ~hard
ground = np.stack([R, G, FB], 2)
Image.fromarray((ground*255).astype(np.uint8)).save(f'{out}/public/tex/ground.webp', lossless=True, method=6)

# --- height field, 6 m grid
dem = np.asarray(Image.open(f'{ref}/dem.png').convert('RGB')).astype(np.float32)
z14, dx, dy = json.load(open(f'{ref}/dem.json'))
dem = nd.gaussian_filter(dem[..., 0]*256 + dem[..., 1] + dem[..., 2]/256 - 32768, 5)
x0, z0, step, nx, nz = -900.0, -1100.0, 8.0, 250, 230
gx, gz = np.meshgrid(x0 + np.arange(nx)*step, z0 + np.arange(nz)*step)
k = 2.0 ** (z14 - Z)
px, py = ((gx/S + OX)/256 + TX)*k - dx, ((gz/S + OY)/256 + TY)*k - dy
ht = nd.map_coordinates(dem, [py*256, px*256], order=1, mode='nearest')
ht = nd.gaussian_filter(ht, 1.5)
base = float(nd.map_coordinates(ht, [[(0-z0)/step], [(0-x0)/step]], order=1)[0])
ht = np.round((ht - base), 2)

# --- walkable grid (1 m) for reachability, course lengths and server checks
gw, gh = int(W*S), int(H*S); gx0, gz0 = (0-OX)*S, (0-OY)*S
def grid(fn):
    im = Image.new('L', (gw*2, gh*2)); fn(ImageDraw.Draw(im), lambda pts: [((p[0]*S)*2, (p[1]*S)*2) for p in pts])
    return np.asarray(im.resize((gw, gh), Image.BOX)) 
solid = grid(lambda d, t: [d.polygon(t(b[2]), fill=255, outline=255) for b in B]) > 90
inside = grid(lambda d, t: d.polygon(t(BOUND), fill=255)) > 128
walk = inside & ~solid
sx, sz = int(SPAWN[0]*S), int(SPAWN[1]*S)
lab, _ = nd.label(walk); main = lab == lab[sz, sx]
assert lab[sz, sx] > 0
clear = nd.distance_transform_edt(~solid)
def snap(p):
    x, y = int(p[0]*S), int(p[1]*S)
    ys, xs = np.nonzero(main & (clear >= 2.2)); i = np.argmin((xs-x)**2 + (ys-y)**2)
    return ((xs[i]+.5)/S, (ys[i]+.5)/S), math.hypot(xs[i]-x, ys[i]-y)
def lengths(src):
    import heapq
    D = np.full(walk.shape, np.inf); s = (int(src[1]*S), int(src[0]*S)); D[s] = 0; q = [(0, s)]
    ok = main & (clear >= 1)
    while q:
        d, (y, x) = heapq.heappop(q)
        if d > D[y, x]: continue
        for a, b, c in ((0,1,1),(1,0,1),(0,-1,1),(-1,0,1),(1,1,1.414),(1,-1,1.414),(-1,1,1.414),(-1,-1,1.414)):
            Y, X = y+a, x+b
            if ok[Y, X] and d+c < D[Y, X]: D[Y, X] = d+c; heapq.heappush(q, (d+c, (Y, X)))
    return D

for w, _, p in roads:
    for q in p:
        i, j = int(q[1]*S), int(q[0]*S)
        if solid[i, j]: print('road inside a building near px', round(q[0]), round(q[1]))
buildings, doors = [], {}
for code, old, poly, h, fl, st, roof, door in B:
    e = dict(code=code, old=old, poly=[m(p) for p in poly], h=h, floors=fl, style=st, roof=roof)
    if door:
        p, moved = snap(door); doors[code] = p; e['door'] = m(p)
        if moved > 6: print('door moved', code, round(moved, 1))
    buildings.append(e)
neigh = [dict(code='', old='', poly=[m(p) for p in F(i)], h=h, floors=fl, style=st, roof=r) for i, h, fl, st, r in NEIGH]

COURSES = [('c1','S동 한 바퀴',['S1','S2','S6']),('c2','정문에서 끝까지',['GATE','L2A','L5','S8']),('c3','본원 대종주',['R4','R1','L1','S4','S8-1'])]
doors['GATE'], _ = snap((300, 1337))
courses = []
for i, name, stops in COURSES:
    tot = 0
    for a, b in zip(stops, stops[1:]):
        tot += float(lengths(doors[a])[int(doors[b][1]*S), int(doors[b][0]*S)])
    courses.append(dict(id=i, name=name, stops=stops, length=round(tot))); print(i, stops, round(tot), 'm')

# --- trees: dart throwing over the tree mask, spacing by surroundings
block = (nd.binary_dilation(bm > .3, iterations=9) | (R > .3) | (plaza_m > .3) | (kerb > .5) | (lawn > .5))
tm = mask(lambda d: stroke(d, smooth(TRACK), 7)) > .3
sm2 = mask(lambda d: stroke(d, STATION, 16)) > .3
cand = np.argwhere(tree & ~block & ~tm & ~sm2); rng.shuffle(cand)
binb = mask(lambda d: d.polygon(sc(BOUND), fill=255)) > .5
near = nd.binary_dilation(binb, iterations=50)
taken = {}; trees = []
for y, x in cand:
    if not (0 < x < W and 200 < y < W): continue
    r = 13 if binb[y, x] else 13 if near[y, x] else 21
    key = (int(x//22), int(y//22))
    if any((x-a)**2 + (y-b)**2 < max(r, c)**2 for i in (-1,0,1) for j in (-1,0,1) for a, b, c in taken.get((key[0]+i, key[1]+j), ())): continue
    taken.setdefault(key, []).append((x, y, r))
    dark = lum[y, x] < 52
    kind = 0 if (rng.random() < (.62 if dark else .22)) else 1 if rng.random() < .55 else 2
    size = (.75 + .5*rng.random()) * (1.12 if not binb[y, x] else 1)
    trees.append([*m((x, y)), kind, round(size, 2)])
# avenue trees along the gate road and the S avenue
for w, kd, p in roads:
    if kd != 'main': continue
    acc = 0
    for a, b in zip(p, p[1:]):
        L = math.hypot(b[0]-a[0], b[1]-a[1]); 
        if L == 0: continue
        t = -acc
        while t + 27 < L:
            t += 27
            for s in (-1, 1):
                off = (w/2 + 3)/S * s
                q = (a[0]+(b[0]-a[0])*t/L - (b[1]-a[1])/L*off, a[1]+(b[1]-a[1])*t/L + (b[0]-a[0])/L*off)
                yi, xi = int(q[1]), int(q[0])
                if bm[max(0,yi-11):yi+12, max(0,xi-11):xi+12].max() > .2 or R[yi, xi] > .2 or plaza_m[yi, xi] > .3 or tm[yi, xi] or sm2[yi, xi]: continue
                key = (int(q[0]//22), int(q[1]//22))
                if any((q[0]-a2)**2+(q[1]-b2)**2 < 81 for i in (-1,0,1) for j in (-1,0,1) for a2, b2, _ in taken.get((key[0]+i, key[1]+j), ())): continue
                taken.setdefault(key, []).append((q[0], q[1], 9)); trees.append([*m(q), 2, round(.72+.22*rng.random(), 2)])
        acc = L - t
door_px = list(doors.values())
trees = [t for t in trees if all(math.hypot(t[0]-m(d)[0], t[1]-m(d)[1]) > 4.5 for d in door_px)]
cars = []
for _, rows in PARK:
    for x1, y1, x2, y2 in rows:
        L = math.hypot(x2-x1, y2-y1)*S; n = int(L/2.6); a = math.atan2(y2-y1, x2-x1)
        for i in range(n):
            if rng.random() < .3: continue
            t = (i+.5)/n; q = (x1+(x2-x1)*t, y1+(y2-y1)*t)
            if bm[int(q[1])-5:int(q[1])+6, int(q[0])-5:int(q[0])+6].max() > .3: continue
            if any(math.hypot(q[0]-d[0], q[1]-d[1])*S < 5 for d in door_px): continue
            cars.append([*m(q), round(-a + (math.pi if rng.random() < .3 else 0), 3), int(rng.integers(0, 6))])
data = dict(
 origin=[36.3970, 127.3588], px=[OX, OY, S], buildings=buildings, neighbours=neigh,
 roads=[dict(w=w, kind=k, pts=[m(p) for p in ps]) for w, k, ps in roads], city=[dict(w=w, pts=[m(p) for p in ps]) for w, ps in city],
 parks=[dict(poly=[m(p) for p in poly], rows=[[*m(r[:2]), *m(r[2:])] for r in rows]) for poly, rows in PARK],
 track=[m(p) for p in TRACK], station=[m(p) for p in STATION], bound=[m(p) for p in BOUND], spawn=m(SPAWN),
 gate=m(doors['GATE']), courses=courses, trees=trees, cars=cars,
 height=dict(x0=x0, z0=z0, step=step, nx=nx, nz=nz, data=[round(float(v), 1) for v in ht.ravel()]))
json.dump(data, open(f'{out}/shared/campus.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('trees', len(trees), 'in play', sum(1 for t in trees if binb[int(t[1]/S+OY), int(t[0]/S+OX)]), 'cars', len(cars), 'height', ht.min(), ht.max(), 'reach', int(main.sum()), 'of', int(walk.sum()))

# preview beside the reference
pv = Image.fromarray(np.clip(np.stack([R*90+G*180+(1-np.maximum(R,G))*(110-60*FB), R*90+G*175+(1-np.maximum(R,G))*(150-60*FB), R*95+G*165+(1-np.maximum(R,G))*70], 2), 0, 255).astype(np.uint8))
d = ImageDraw.Draw(pv)
for b in buildings+neigh:
    pts = [(p[0]/S+OX, p[1]/S+OY) for p in b['poly']]; d.polygon(pts, fill=(235,225,205) if b['code'] else (190,190,190), outline='black')
    if b['code']: d.text((sum(p[0] for p in pts)/len(pts)-10, sum(p[1] for p in pts)/len(pts)-5), b['code'], fill='red')
for t in trees: x, y = t[0]/S+OX, t[1]/S+OY; d.ellipse([x-3,y-3,x+3,y+3], fill=[(20,70,40),(40,110,40),(70,140,50)][t[2]])
for c in cars: x, y = c[0]/S+OX, c[1]/S+OY; d.rectangle([x-2,y-2,x+2,y+2], fill='white')
d.line(smooth(TRACK), fill='blue', width=4); d.line(BOUND+BOUND[:1], fill='magenta', width=2)
for c, p in doors.items(): d.ellipse([p[0]-4,p[1]-4,p[0]+4,p[1]+4], fill='yellow', outline='red')
s2 = Image.open(f'{ref}/sat.png').convert('RGB'); o = Image.new('RGB', (2600, 1340)); 
o.paste(pv.crop((60,300,1360,1640)), (0,0)); ds = ImageDraw.Draw(s2); ds.line(BOUND+BOUND[:1], fill='magenta', width=2)
for c, p in doors.items(): ds.ellipse([p[0]-4,p[1]-4,p[0]+4,p[1]+4], fill='yellow', outline='red')
o.paste(s2.crop((60,300,1360,1640)), (1300,0)); o.save(f'{ref}/preview.jpg', quality=88)
