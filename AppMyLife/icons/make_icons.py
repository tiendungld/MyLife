"""Sinh icon PNG cho AppMyLife (thuần Python, không cần thư viện ngoài)."""
import math, struct, zlib, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else 'icons'

def lerp(a, b, t): return a + (b - a) * t
def mix(c1, c2, t): return tuple(lerp(c1[i], c2[i], t) for i in range(3))
def hexc(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))

BG1, BG2 = hexc('#1e293b'), hexc('#0b1120')
M1, M2 = hexc('#fde68a'), hexc('#f59e0b')
STAR = hexc('#38bdf8')

def cov(sd): return max(0.0, min(1.0, 0.5 - sd))

def rrect_sd(x, y, s, r):
    # rounded rect [0,s]^2, radius r
    cx, cy = abs(x - s / 2) - (s / 2 - r), abs(y - s / 2) - (s / 2 - r)
    ox, oy = max(cx, 0), max(cy, 0)
    return math.hypot(ox, oy) + min(max(cx, cy), 0) - r

def render(size, full_bleed=False, content_scale=1.0):
    k = size / 512.0
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            x, y = px + 0.5, py + 0.5
            # toạ độ trong hệ 512 (có scale nội dung quanh tâm)
            u = (x / k - 256) / content_scale + 256
            v = (y / k - 256) / content_scale + 256
            t = (x + y) / (2 * size)
            col = mix(BG1, BG2, t)
            a_bg = 1.0 if full_bleed else cov(rrect_sd(x, y, size, 112 * k))
            # trăng lưỡi liềm
            s = k * content_scale
            d1 = math.hypot(u - 240, v - 262) - 150
            d2 = 140 - math.hypot(u - 300, v - 205)
            a = cov(max(d1, d2) * s)
            if a > 0:
                col = mix(col, mix(M1, M2, max(0, min(1, (u + v - 224) / 600))), a)
            for (cx, cy, r, op) in ((372, 150, 16, 1.0), (318, 112, 9, 0.7)):
                a = cov((math.hypot(u - cx, v - cy) - r) * s) * op
                if a > 0: col = mix(col, STAR, a)
            row += bytes([int(round(c)) for c in col] + [int(round(a_bg * 255))])
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

os.makedirs(OUT, exist_ok=True)
jobs = [
    ('icon-192.png', 192, False, 1.0),
    ('icon-512.png', 512, False, 1.0),
    ('icon-maskable-512.png', 512, True, 0.78),
    ('apple-touch-icon.png', 180, True, 0.9),
]
for name, size, fb, sc in jobs:
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(render(size, fb, sc))
    print('ok', name)
