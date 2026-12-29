"""Players who join, run for the real time, signal their start and upload the trace, over plain sockets like a browser's.

bun tools/bot_runs.ts > runs.json
python3 tools/load.py runs.json HOST PLAYERS SECONDS ARRIVE_WITHIN [edge ips, comma separated] [url to watch ...]
"""
import base64, json, os, random, socket, ssl, struct, sys, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

runs, host, players, seconds, arrive = json.load(open(sys.argv[1])), sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
edges = [e for e in (sys.argv[6] if len(sys.argv) > 6 else '').split(',') if e] or sorted({a[4][0] for a in socket.getaddrinfo(host, 443, socket.AF_INET)})
watch = sys.argv[7:]
tls, lock, begun = ssl.create_default_context(), threading.Lock(), time.time()
tag = base64.b32encode(os.urandom(2)).decode()[:3].lower()
spans, count, refusals = {}, dict(sockets=0, retried=0, gave_up=0, saved=0, open=0, peak=0), {}

def bump(k, n=1):
    with lock:
        count[k] += n
        count['peak'] = max(count['peak'], count['open'])
def need(s, n):
    b = b''
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c: raise ConnectionError('short')
        b += c
    return b
def once(ask):
    s = socket.socket(); s.settimeout(7); bump('sockets'); bump('open')
    try:
        s.connect((random.choice(edges), 443)); s = tls.wrap_socket(s, server_hostname=host); s.settimeout(9)
        s.sendall(f'GET /kimm-treasure/ws HTTP/1.1\r\nHost: {host}\r\nOrigin: https://orientpine.github.io\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\n\r\n'.encode())
        head = b''
        while not head.endswith(b'\r\n\r\n'): head += need(s, 1)
        if b' 101' not in head[:14]: raise ConnectionError(head[:20].decode())
        m, k = json.dumps(ask).encode(), os.urandom(4)
        size = bytes([0x80 | len(m)]) if len(m) < 126 else b'\xfe' + struct.pack('>H', len(m)) if len(m) < 65536 else b'\xff' + struct.pack('>Q', len(m))
        s.sendall(b'\x81' + size + k + bytes(c ^ k[i & 3] for i, c in enumerate(m)))
        _, n = need(s, 2); n &= 127
        if n == 126: n = struct.unpack('>H', need(s, 2))[0]
        elif n == 127: n = struct.unpack('>Q', need(s, 8))[0]
        answer = json.loads(need(s, n))
        head = need(s, 2); body = need(s, head[1] & 127)
        s.sendall(bytes([0x88, 0x80 | len(body)]) + b'\0\0\0\0' + body)
        s.settimeout(2)
        try: s.recv(1)
        except OSError: pass
        return answer
    finally:
        s.close(); bump('open', -1)
def ask(m, patience=45):
    t0, i = time.time(), 0
    while True:
        try:
            a = once(m)
            with lock:
                spans.setdefault(m['t'], []).append(time.time() - t0)
                if a['t'] == 'nope': refusals[a['why']] = refusals.get(a['why'], 0) + 1
            return a
        except (OSError, ValueError):
            pass
        if time.time() - t0 > patience:
            if m['t'] not in ('boards', 'go'): bump('gave_up')
            return {'t': 'none'}
        bump('retried')
        time.sleep(min(4, .4 * 1.5 ** i) * (.3 + 1.4 * random.random())); i += 1
def play(i):
    time.sleep(random.random() * arrive)
    me, n = ask(dict(t='join', nick=f'부하{tag}{i}')), i
    tickets = {t['mode']: t for t in me.get('next', [])}
    while me['t'] == 'welcome' and time.time() - begun < seconds:
        r = runs[n % len(runs)]; n += 1
        ticket = tickets.pop(r['mode'], None) or ask(dict(t='start', token=me['token'], mode=r['mode']))
        if ticket['t'] != 'ticket': return
        go = time.time() + 3
        time.sleep(4.5 + 6 * random.random())
        ask(dict(t='go', run=ticket['run'], ago=(time.time() - go) * 1000), 0)
        time.sleep(max(0, go + r['ms'] / 1000 + .05 - time.time()))
        done = ask(dict(t='finish', token=me['token'], run=ticket['run'], trace=r['trace']))
        if done.get('saved'): bump('saved')
        tickets.update({t['mode']: t for t in done.get('next', [])})
        if random.random() < .3: ask(dict(t='boards'), 5)
        time.sleep(1.5 + 3 * random.random())
over = threading.Event()
def probe(url):
    out = []
    while not over.wait(.3):
        t = time.time()
        try: urllib.request.urlopen(url, timeout=10).read(); out.append(time.time() - t)
        except OSError: out.append(10)
    return out
ms = lambda v: dict(n=len(v), p50=round(sorted(v)[len(v)//2]*1000), p95=round(sorted(v)[int(len(v)*.95)]*1000), max=round(max(v)*1000)) if v else None
with ThreadPoolExecutor(players + len(watch)) as ex:
    probes = [ex.submit(probe, u) for u in watch]
    list(ex.map(play, range(players)))
    over.set()
    watched = {u: ms(p.result()) for u, p in zip(watch, probes)}
print('LOAD', json.dumps(dict(players=players, edges=len(edges), arrive_within=arrive, took=round(time.time() - begun), **count, refusals=refusals, ms={k: ms(v) for k, v in spans.items()}, watch=watched), ensure_ascii=False))
sys.exit(1 if count['gave_up'] or refusals or len(spans.get('join', [])) < players else 0)
