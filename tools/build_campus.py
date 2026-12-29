"""Build shared/campus.json and public/tex/ground.webp from public map data.

Inputs (not committed): osm.json (Overpass), glo30.tif (Copernicus GLO-30 tile N36 E127).
Outlines below are drawn by hand in the pixel frame of a zoom 18 web map and converted to metres; no imagery is read:
x = east, z = south, origin = 36.3970N 127.3588E, 1 px = 0.4807 m.
Building names follow the site plan KIMM publishes at https://www.kimm.re.kr/daejeon
"""
import json, math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
import terrain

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

def smooth(pts, it=3):
    for _ in range(it):
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            q += [(a[0]*.75+b[0]*.25, a[1]*.75+b[1]*.25), (a[0]*.25+b[0]*.75, a[1]*.25+b[1]*.75)]
        pts = q + [pts[-1]]
    return pts
F = foot
mpx = lambda x, z: (x/S + OX, z/S + OY)
s67 = F(938471621)
cut = ((960, 676), (1150, 627))
# code, old name, outline, height m, storeys, wall style, roof, entrance px
B = [
 ('R1','1동',F(474323840),17,4,'stone','white',(690,1186)),
 ('R2','13동',F(474323839),16.5,3,'panel','white',(556,1300)),
 ('','R2 별관',F(938471586),9,2,'dark','dark',None),
 ('S1','2동',F(938471606),12.6,3,'panel','beige',(752,1012)),
 ('S1-2','실험2',F(938471608),8,2,'metal','blue',(716,893)),
 ('S1-3','실험3',F(938471612),7,2,'metal','green',(796,948)),
 ('S2','3동',F(938471609),12.6,3,'panel','beige',(1006,872)),
 ('S3','4동',F(938471611),12.6,3,'panel','olive',(870,848)),
 ('S4','12동',F(938471613),12.8,3,'panel','blue',(872,722)),
 ('S5','5동',F(938471619),12,3,'panel','olive',(1100,836)),
 ('S6','6동',clip(s67,*cut,False),12.6,3,'panel','beige',(1090,724)),
 ('S7','7동',clip(s67,*cut,True),12.6,3,'panel','beige',(1040,582)),
 ('S8','8동',F(938471624),12,3,'panel','mint',(1008,572)),
 ('S8-1','실험8',F(938471623),11,2,'lab','white',(1106,470)),
 ('','실험시설',F(938471622),9,2,'metal','olive',None),
 ('L1','11동',F(938471597),12.6,3,'panel','teal',(318,1158)),
 ('L2A','14A동',F(474323835),16.5,4,'slab','solar',(238,984)),
 ('L2B','14B동',F(938471596),16.5,4,'slab','solar',(268,944)),
 ('L2C','14C동',F(474323836),16.5,4,'slab','solar',(326,930)),
 ('L2D','14D동',F(938471592),9,2,'panel','white',(428,846)),
 ('L3','16동',[mpx(*q) for q in [(-165,27.5),(-136.7,-2),(-161.2,-27.5),(-186.8,0.4)]],21,5,'panel','solar',(334,1010)),
 ('L4','9동',F(938471600)[:4],10.5,2,'panel','dark',(584,858)),
 ('L5','15동',F(938471601),20.5,5,'panel','solar',(628,848)),
 ('L5-1','실험9',F(938471615),8,2,'metal','white',(640,712)),
 ('L5-2','실험5',F(938471617),6,1,'metal','blue',(708,652)),
 ('L3-1','실험4',[(486,1080),(560,1002),(574,1016),(502,1094)],5,1,'metal','blue',(528,1098)),
 ('R1-1','COP10',F(938471636),7,2,'metal','sky',(934,1254)),
 ('R1-2','실험6',F(938471635),11,2,'metal','white',(1104,1262)),
 ('R3','2기숙사',F(938471644),14.4,4,'dorm','white',(858,1500)),
 ('R4','1기숙사',F(938471643),17,5,'dorm','white',(972,1500)),
]
# neighbours outside the play area: shapes only, no names
NEIGH = [(938471602,17,3,'metal','gray'),(938471603,9,2,'metal','white'),(938471605,11,2,'metal','olive'),
 (938471634,12,3,'metal','olive'),(938471627,9,3,'panel','white'),(938471628,5,1,'metal','gray'),(938471629,14,4,'panel','beige'),
 (938721544,9,3,'panel','gray'),(937111673,8,2,'metal','gray'),(937111676,6,1,'metal','sky'),(575248325,9,2,'metal','blue'),
 (937286180,12,3,'metal','white'),(937286181,12,3,'metal','white'),(937063333,9,2,'metal','gray'),(575244787,9,2,'metal','white'),(937063334,9,2,'metal','gray')]

ROADS = [ # width m, kind, centreline
 (11,'main',[(236,1360),(300,1337),(370,1313),(430,1287),(500,1240),(580,1190),(612,1162),(650,1127),(735,1072),(763,1057),(822,1022),(900,980),(1000,936),(1050,917),(1100,908),(1200,902),(1240,894)]),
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
 (3,'path',[(505,1240),(509,1258),(513,1276),(520,1300)]),
 (5,'lane',[(622,1242),(640,1300),(655,1330),(664,1372),(600,1412),(480,1470),(440,1484)]),
 (5,'lane',[(465,1190),(490,1160)]),
 (5,'lane',[(790,955),(770,1000),(768,1036)]),
 (5,'lane',[(850,1440),(836,1466)]),
 (6,'lane',[(323,1330),(334,1340),(354,1382),(380,1424)]),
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
COURT = smooth([mpx(*q) for q in [(-20,67),(-46,72),(-55,86),(-40,102),(-29,114),(-19,109),(-8,88),(-20,67)]], 2)[:-1]
PLAZA = [[(490,1292),(588,1232),(620,1290),(602,1322),(560,1328),(512,1334)],
 [(228,972),(262,940),(300,944),(302,980),(262,1022),(246,1012)],
 [mpx(*q) for q in [(-244,150),(-206,137),(-196,141),(-200,146),(-238,159)]], [mpx(*q) for q in [(-233,172),(-204,161),(-150,142),(-148,147),(-196,168),(-214,186),(-226,190)]]]
PLAZA += [[mpx(*q) for q in [(-22.5,64),(-6,60),(-4,94),(-19,112),(-23,109),(-21.4,99),(-20.6,88),(-21.4,77)]]]
LAWN = []
# paving that cuts into asphalt: the entrance apron of R1
BEDS = [[mpx(*q) for q in [(-22.5,64),(-6,60),(-4,94),(-19,112),(-23,109),(-21.4,99),(-20.6,88),(-21.4,77)]]]
# test bed parts in its own frame: s from, s to, t from, t to
YARD = {'south':(0,38.5,-.15,.15),'west':(-.15,.15,0,14.4),'north':(0,52.2,14.25,14.55),'east':(52,52.3,-3.8,14.4),'cabin':(46.4,51.4,1.3,11.1),
 'shedNorth':(43,52,-4,-3.8),'shedBack':(51.8,52,-12.6,-4),'shedSouth':(43,52,-12.6,-12.4),'shedFront':(42.8,43,-12.6,-8.6),'store':(-12.5,-2.5,-1.6,1),'digger':(20.2,27.2,3.7,6.9),'glassA':(-30.2,-22.4,-1.7,1.9),'glassB':(-20.6,-12.9,-1.7,1.9)}
ASPHALT = [[(-39,-7.6),(43,-7.6),(43,-12.4),(52,-12.4),(52,14.4),(38,14.4),(38,.6),(-.6,.6),(-.6,-1.9),(-39,-1.9)],[(0,0),(39.5,0),(39.5,14.4),(0,14.4)]]
GATEHOUSE = (25,39,10.6,15.4)  # pavilion behind the gate beam: metres in from the start line, metres right of the road centre
WALKS = {'L2D','L5-2','R3','L1','L5','L5-1','R1-1','R1-2','S2','S3','S5','S6','S7','L2A','L3-1'}
ISLAND = [(mpx(-29,88.5),14),((265,977),14)]
# brick footpaths of the gate park, 2.6 m wide
PATHS = [[mpx(*q) for q in w] for w in [
 [(-149,62),(-153,76),(-166,84),(-176,92),(-184,96),(-188,103)], [(-131,82),(-141,94),(-150,96),(-158,89),(-164,100),(-172,104),(-178,98)], [(-198,144),(-206,130),(-203,116),(-194,107),(-188,104)], [(-203,116),(-216,112),(-222,122),(-214,136)]]]
PATIO = [(mpx(-188.5,103.4),13), (mpx(-139,88),11)]
# woods, traced as outlines; the rest of the open ground is lawn
WOODS = [
 [(-157,38),(-140,20),(-112,-4),(-88,-30),(-66,-62),(-42,-104),(-12,-160),(12,-206),(30,-232),(52,-222),(38,-190),(8,-128),(-22,-72),(-46,-30),(-72,4),(-104,30),(-140,52)],
 [(-166,54),(-186,64),(-206,76),(-228,90),(-250,96),(-262,70),(-272,30),(-262,28),(-250,60),(-238,76),(-216,70),(-190,56),(-170,46)],
 [(-250,128),(-236,146),(-216,138),(-222,116),(-232,96),(-252,100)], [(-224,196),(-202,178),(-186,186),(-178,212),(-186,250),(-206,248)],
 [(-150,150),(-112,128),(-104,134),(-112,142),(-150,160),(-172,164),(-172,154)],
 [(-60,60),(-20,36),(10,20),(16,30),(-14,48),(-22,62),(-52,72)], [(-60,132),(-44,136),(-14,190),(10,218),(16,260),(16,292),(-200,292),(-186,254),(-120,222),(-58,196),(-38,186)],
 [(-20,140),(12,150),(40,138),(74,142),(94,150),(130,146),(176,142),(206,138),(290,150),(420,120),(560,60),(760,40),(890,60),(890,700),(-120,700),(-150,420),(-60,300),(170,290),(178,232),(160,196),(122,172),(88,166),(56,184),(38,204),(14,196),(-4,166)],
 [(74,-262),(98,-326),(150,-344),(158,-300),(164,-262),(120,-254)], [(196,-196),(214,-240),(268,-222),(270,-170),(238,-150),(210,-206)],
 [(-300,-24),(-252,-54),(-200,-88),(-148,-120),(-98,-153),(-48,-186),(2,-219),(40,-243),(34,-254),(-6,-229),(-56,-196),(-106,-163),(-156,-130),(-208,-98),(-260,-64),(-308,-34)],
 [(-890,-60),(-560,-160),(-420,-190),(-300,-246),(-180,-316),(-60,-400),(60,-480),(200,-560),(330,-660),(330,-1090),(-890,-1090)], [(330,-330),(420,-420),(600,-420),(760,-300),(600,-180),(420,-200)],
]
WOODS = [[mpx(*q) for q in w] for w in WOODS]
YARDS = [[mpx(*q) for q in w] for w in [
 [(-140,-10),(-78,-66),(-70,-58),(-134,2)], [(20,-140),(118,-168),(126,-146),(30,-116)], [(94,-206),(196,-236),(200,-226),(98,-196)], [(188,-30),(222,-40),(226,-60),(196,-52)], [(-214,84),(-160,42),(-154,48),(-206,90)]]]
# where the maglev test line stood until it was taken down: kept clear of trees
CLEARED = [[(1012,372),(975,408),(935,448),(890,520),(862,565),(800,662),(740,760),(690,846),(645,935),(600,1010),(572,1052)],
 [(250,1230),(224,1186),(210,1135),(214,1090),(234,1052),(270,1018),(320,970),(420,872),(510,786),(620,680),(720,590),(800,522),(846,484)]]
PLATFORM = [(612,992),(570,1056)]
BOUND = [(228,1356),(206,1290),(176,1210),(140,1110),(132,1010),(116,955),(220,878),(360,790),(500,700),(640,610),(760,524),(838,470),(866,462),(900,462),(980,398),(1050,330),(1088,318),(1190,306),(1262,400),(1200,512),(1212,560),(1246,590),(1330,684),(1216,716),(1254,890),(1180,914),(1060,932),(930,990),(850,1030),(906,1110),(944,1160),(950,1192),(1070,1190),(1220,1190),(1244,1290),(1120,1316),(1000,1322),(1010,1370),(1080,1440),(1090,1500),(1064,1600),(980,1624),(780,1590),(772,1500),(716,1400),(690,1390),(560,1450),(350,1580),(300,1480),(250,1390)]
WOODED = BOUND
BOUND = [q for p in BOUND for q in ([p] if p != (1190,306) else [mpx(*terrain.yard(*c)) for c in ((-1,14.9),(52.7,14.9),(52.7,-13.6))])]
SPAWN = mpx(-233.6, 162.7)

W = H = 1792
PARK.append((COURT, [[*mpx(-44.5,95), *mpx(-35.5,106.5)], [*mpx(-45,75), *mpx(-27,70.8)]]))
SS = 2
def mask(draw_fn, blur=0):
    im = Image.new('L', (W*SS, H*SS)); draw_fn(ImageDraw.Draw(im))
    im = im.resize((W, H), Image.BOX)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur)) if blur else im).astype(np.float32) / 255
sc = lambda pts: [(p[0]*SS, p[1]*SS) for p in pts]
def merge(a, b, k):
    """Union of two signed distances with corners rounded over k metres."""
    h = np.clip(.5 + .5*(a - b)/k, 0, 1); return b + (a - b)*h + k*h*(1 - h)
def reach(lines, k=0):
    """Metres inside (+) or outside (-) of the nearest strip; with k, forks and junctions get rounded corners."""
    D = np.full((H, W), -9., np.float32)
    for w, pts in lines:
        one = np.full((H, W), -9., np.float32)
        for a, b in zip(pts, pts[1:]):
            r = (w/2 + 9)/S; x0, x1 = int(max(0, min(a[0], b[0])-r)), int(min(W, max(a[0], b[0])+r+2)); y0, y1 = int(max(0, min(a[1], b[1])-r)), int(min(H, max(a[1], b[1])+r+2))
            if x0 >= x1 or y0 >= y1: continue
            yy, xx = np.mgrid[y0:y1, x0:x1] + .5; dx, dy = b[0]-a[0], b[1]-a[1]
            t = np.clip(((xx-a[0])*dx + (yy-a[1])*dy)/(dx*dx + dy*dy + 1e-9), 0, 1)
            one[y0:y1, x0:x1] = np.maximum(one[y0:y1, x0:x1], w/2 - np.hypot(xx-a[0]-dx*t, yy-a[1]-dy*t)*S)
        D = merge(D, one, k) if k else np.maximum(D, one)
    return D
# stored so that 0.5 is the edge and one metre is 0.4
paint = lambda d: np.clip(.5 + d*.4, 0, 1)
band = lambda lines: paint(reach(lines))
def stroke(d, pts, w):
    d.line(sc(pts), fill=255, width=max(1, round(w/S*SS)), joint='curve')
    r = w/S*SS/2
    for p in sc(pts): d.ellipse([p[0]-r, p[1]-r, p[0]+r, p[1]+r], fill=255)

roads = [(w, k, smooth(p)) for w, k, p in ROADS if k != 'path']
paths = [(w, smooth(p)) for w, k, p in ROADS if k == 'path']
city = [(w, smooth(p)) for w, p in CITY]
bpoly = lambda d: [d.polygon(sc(b[2]), fill=255) for b in B] + [d.polygon(sc(F(n[0])), fill=255) for n in NEIGH]
bm = mask(bpoly)
def lots(polys):
    """The same measure for outlines, so parking edges stay as clean as road edges."""
    D = np.full((H, W), -9., np.float32)
    for p in polys:
        x0, y0 = (max(0, int(min(q[i] for q in p)) - 19) for i in (0, 1)); x1, y1 = (min(W, int(max(q[i] for q in p)) + 20) for i in (0, 1))
        yy, xx = np.mgrid[y0:y1, x0:x1] + .5; ring = [(*q, 0) for q in p]
        D[y0:y1, x0:x1] = np.maximum(D[y0:y1, x0:x1], np.maximum(-9, terrain.seg(xx, yy, ring + ring[:1])[0]*S*np.where(terrain.inside(xx, yy, list(p)), 1, -1)))
    return D
hard_m = paint(merge(reach([(w, p) for w, _, p in roads] + city, 3.5), lots([p for p, _ in PARK]), 1.5))
plaza_m = mask(lambda d: [d.polygon(sc(p), fill=255) for p in PLAZA])
kerb = band([(2.6, smooth(p)) for p in PATHS] + [(w + 3, p) for w, p in paths] + [(w + 4.4, p) for w, k, p in roads if k == 'main'] + [(w + 5, p) for w, p in city[:3]])
lawn = mask(lambda d: [d.polygon(sc(p), fill=255) for p in LAWN] + [d.ellipse([(c[0]-r)*SS, (c[1]-r)*SS, (c[0]+r)*SS, (c[1]+r)*SS], fill=255) for c, r in ISLAND])
apron = nd.gaussian_filter(nd.binary_dilation(bm > .5, iterations=6).astype(np.float32), 1)
yards = mask(lambda d: [d.polygon(sc(p), fill=255) for p in YARDS] + [d.ellipse([(c[0]-r)*SS, (c[1]-r)*SS, (c[0]+r)*SS, (c[1]+r)*SS], fill=255) for c, r in PATIO])
woods = mask(lambda d: [d.polygon(sc(p), fill=255) for p in WOODS])
R = np.minimum(hard_m, paint(lots(BEDS))*-1 + 1) * (1 - lawn)
G = np.clip(np.maximum.reduce([plaza_m, kerb, apron, yards]), 0, 1) * (1 - lawn)
hard = np.maximum(R, G) > .45
FB = nd.gaussian_filter(woods, 5) * ~hard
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
block = (nd.binary_dilation(bm > .3, iterations=9) | (R > .2) | (G > .3) | (lawn > .5) | (band([(5, [mpx(*q[:2]) for q in terrain.STREAM])]) > .5))
tm = mask(lambda d: [stroke(d, smooth(t), 7) for t in CLEARED]) > .3
sm2 = mask(lambda d: stroke(d, PLATFORM, 16)) > .3
binb = mask(lambda d: d.polygon(sc(WOODED), fill=255)) > .5
near = nd.binary_dilation(binb, iterations=50)
taken = {}; trees = []
def free(x, y, r):
    k = (int(x//22), int(y//22)); return not any((x-a)**2 + (y-b)**2 < max(r, c)**2 for i in (-1,0,1) for j in (-1,0,1) for a, b, c in taken.get((k[0]+i, k[1]+j), ()))
def plant(x, y, r, kind, size): taken.setdefault((int(x//22), int(y//22)), []).append((x, y, r)); trees.append([*m((x, y)), kind, round(size, 2)])
# rows first: the metasequoia avenue from the gate, zelkovas along the other main roads
for i, (w, kd, p) in enumerate(roads):
    if kd != 'main': continue
    gate_road = i == 0; gap = 8.6/S if gate_road else 11/S; run, nxt = 0, 66/S if gate_road else 4/S
    for a, b in zip(p, p[1:]):
        L = math.hypot(b[0]-a[0], b[1]-a[1])
        while L and nxt < run + L:
            t = (nxt-run)/L; nxt += gap
            for side in (-1, 1):
                off = (w/2 + 1.5)/S*side; x, y = a[0]+(b[0]-a[0])*t-(b[1]-a[1])/L*off, a[1]+(b[1]-a[1])*t+(b[0]-a[0])/L*off; yi, xi = int(y), int(x)
                if bm[max(0,yi-9):yi+10, max(0,xi-9):xi+10].max() > .2 or R[yi, xi] > .15 or tm[yi, xi] or sm2[yi, xi] or not free(x, y, 11): continue
                plant(x, y, 12, 2 if gate_road else 1, (1.02 if gate_road else .72) + .2*rng.random())
        run += L
cand = np.argwhere((woods > .5) & ~block & ~tm & ~sm2); rng.shuffle(cand)
for y, x in cand:
    if not (0 < x < W and 200 < y < W): continue
    r = 13 if near[y, x] else 21
    if not free(x, y, r): continue
    u = rng.random(); kind = 0 if u < .45 else 1 if u < .85 else 2
    plant(x, y, r, kind, (.78 + .45*rng.random())*(1 if binb[y, x] else 1.12))
# single trees on the lawns
cand = np.argwhere(binb & (woods < .1) & ~block & ~tm & ~sm2); rng.shuffle(cand)
for y, x in cand[:2600]:
    if free(x, y, 26): plant(x, y, 13, 0 if rng.random() < .5 else 1, .6 + .35*rng.random())
door_px = list(doors.values())
trees = [t for t in trees if math.hypot(t[0]+22, t[1]-88.5) > 26 and all(math.hypot(t[0]-m(d)[0], t[1]-m(d)[1]) > 4.5 for d in door_px)]
# paved walks from the doors that would otherwise open onto lawn, painted last so that nothing above moves
def door_foot(poly, x, z):
    best = None
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        l2 = (bx-ax)**2 + (bz-az)**2
        if l2 < 25: continue
        k = min(.95, max(.05, ((x-ax)*(bx-ax) + (z-az)*(bz-az))/l2)); q = (ax + (bx-ax)*k, az + (bz-az)*k); d = math.hypot(x-q[0], z-q[1])
        if not best or d < best[0]: best = (d, q)
    return best[1]
roofs = nd.binary_dilation(bm > .3, iterations=8); ys, xs = np.nonzero((R > .6) | ((G > .6) & ~roofs)); far_x, far_z = (xs + .5 - OX)*S, (ys + .5 - OY)*S
walks = []
for b in buildings:
    if b['code'] not in WALKS: continue
    x, z = b['door']; near_cells = np.argsort((far_x-x)**2 + (far_z-z)**2)[:4000:5]
    clear_way = lambda q: not any(terrain.inside(np.linspace(x, q[0], 40), np.linspace(z, q[1], 40), o['poly']).any() for o in buildings)
    end = next(q for q in ((far_x[i], far_z[i]) for i in near_cells) if clear_way(q)); L = math.hypot(end[0]-x, end[1]-z) or 1
    walks.append((b['code'], [door_foot(b['poly'], x, z), (x, z), (end[0] + (end[0]-x)/L*.8, end[1] + (end[1]-z)/L*.8)]))
G = np.maximum(G, band([(3, [mpx(*q) for q in w]) for _, w in walks])*(1 - lawn)); FB = FB*(G < .45)
R = np.maximum(R, paint(lots([[mpx(*terrain.yard(*q)) for q in p] for p in ASPHALT]))); G = G*(R < .5); FB = FB*(R < .4)
ground = np.stack([R, G, FB], 2)
Image.fromarray((ground*255).astype(np.uint8)).save(f'{out}/public/tex/ground.webp', lossless=True, method=6)
# trees step aside from a walk, further at L1 where two stood in front of the door
def off(x, z, w): return float(terrain.seg(np.array([x]), np.array([z]), [(*q, 0) for q in w])[0][0])
busy = (R > .2) | (G > .3) | (lawn > .5) | roofs; kept = [t for t in trees if all(off(t[0], t[1], w) > (7 if c == 'L1' else 2.6) for c, w in walks)]
for t in [t for t in trees if t not in kept]:
    spots = [(t[0] + r*math.cos(a), t[1] + r*math.sin(a)) for r in range(2, 16) for a in np.arange(0, 6.28, .4)]
    ok = lambda x, z: not busy[int(z/S+OY), int(x/S+OX)] and all(off(x, z, w) > (7 if c == 'L1' else 2.8) for c, w in walks) and all(math.hypot(x-o[0], z-o[1]) > 5 for o in kept)
    to = next((q for q in spots if ok(*q)), None); print('tree', t[:2], '->', to and [round(float(v), 1) for v in to])
    if to: kept.append([round(float(to[0]), 2), round(float(to[1]), 2), *t[2:]])
def in_yard(x, z): s, t = terrain.yard_frame(x, z); return -40 < s < 54 and -14 < t < 17
trees = [t for t in kept if not in_yard(t[0], t[1])]
for s, t, size in ((56,-10,1.05),(57.5,-5,.95),(56.5,.5,1.1),(58.5,5,1),(56.5,10,.9),(61,-8,1.15),(62,-1,1),(61.5,7,1.1),(48,-17,.95),(53,-16,1.05)): trees.append([*(round(float(v), 2) for v in terrain.yard(s, t)), 0, size])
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
def latlon(x, z):
    X, Y = ((np.asarray(x)/S + OX)/256 + TX)/N, ((np.asarray(z)/S + OY)/256 + TY)/N
    return np.degrees(np.arctan(np.sinh(np.pi*(1 - 2*Y)))), X*360 - 180
la, lo = latlon(np.array([-920, 1120]), np.array([760, -1120]))
heights = terrain.build(terrain.read_glo30(f'{ref}/glo30.tif', la, lo), latlon, [(w, [m(p) for p in ps]) for w, _, ps in ROADS], [(w, [m(p) for p in ps]) for w, ps in CITY], buildings, neigh)
# walls that are not buildings: the server and the player's feet treat them alike, the renderer draws them elsewhere
rect = lambda at, r: [[round(float(v), 2) for v in at(*q)] for q in ((r[0], r[2]), (r[1], r[2]), (r[1], r[3]), (r[0], r[3]))]
gx, gz = m(doors['GATE']); by_gate = lambda along, right: (gx - .6 + .944*along + .331*right, gz - 1.4 - .331*along + .944*right)
for poly in [rect(terrain.yard, r) for r in YARD.values()] + [rect(by_gate, GATEHOUSE)]: buildings.append(dict(code='', old='', poly=poly, h=3, floors=1, style='none', roof='white'))
data = dict(
 yard=dict(o=terrain.YARD['o'], u=terrain.YARD['u'], mound=terrain.YARD['mound'], parts=YARD), gatehouse=GATEHOUSE, origin=[36.3970, 127.3588], px=[OX, OY, S], buildings=buildings, neighbours=neigh,
 roads=[dict(w=w, kind=k, pts=[m(p) for p in ps]) for w, k, ps in roads], city=[dict(w=w, pts=[m(p) for p in ps]) for w, ps in city],
 parks=[dict(poly=[m(p) for p in poly], rows=[[*m(r[:2]), *m(r[2:])] for r in rows]) for poly, rows in PARK],
 bound=[m(p) for p in BOUND], spawn=m(SPAWN),
 gate=m(doors['GATE']), courses=courses, trees=trees, cars=cars,
 stream=[[round(x, 1), round(z, 1)] for x, z, _ in terrain.STREAM],
 heights=[dict(x0=h['x0'], z0=h['z0'], step=h['step'], nx=h['nx'], nz=h['nz'], delta=np.diff(h['data'].ravel(), prepend=0).tolist()) for h in heights])
json.dump(data, open(f'{out}/shared/campus.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('trees', len(trees), 'in play', sum(1 for t in trees if binb[int(t[1]/S+OY), int(t[0]/S+OX)]), 'cars', len(cars), 'height', [(h['data'].min()/100, h['data'].max()/100) for h in heights], 'reach', int(main.sum()), 'of', int(walk.sum()))

# preview beside the reference
pv = Image.fromarray(np.clip(np.stack([R*90+G*180+(1-np.maximum(R,G))*(110-60*FB), R*90+G*175+(1-np.maximum(R,G))*(150-60*FB), R*95+G*165+(1-np.maximum(R,G))*70], 2), 0, 255).astype(np.uint8))
d = ImageDraw.Draw(pv)
for b in buildings+neigh:
    pts = [(p[0]/S+OX, p[1]/S+OY) for p in b['poly']]; d.polygon(pts, fill=(235,225,205) if b['code'] else (190,190,190), outline='black')
    if b['code']: d.text((sum(p[0] for p in pts)/len(pts)-10, sum(p[1] for p in pts)/len(pts)-5), b['code'], fill='red')
for t in trees: x, y = t[0]/S+OX, t[1]/S+OY; d.ellipse([x-3,y-3,x+3,y+3], fill=[(20,70,40),(40,110,40),(70,140,50)][t[2]])
for c in cars: x, y = c[0]/S+OX, c[1]/S+OY; d.rectangle([x-2,y-2,x+2,y+2], fill='white')
d.line(BOUND+BOUND[:1], fill='magenta', width=2)
for c, p in doors.items(): d.ellipse([p[0]-4,p[1]-4,p[0]+4,p[1]+4], fill='yellow', outline='red')
pv.crop((60,300,1360,1640)).save(f'{ref}/preview.jpg', quality=88)
