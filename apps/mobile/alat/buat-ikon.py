"""Membuat ikon & layar pembuka Android (desain sendiri): kalender putih bertanda centang lime di atas biru tua."""
import glob, os
from PIL import Image, ImageDraw

NAVY, PUTIH, LIME = (19, 41, 75), (255, 255, 255), (163, 230, 53)
RES = 'android/app/src/main/res'

def gambar_kalender(s):
    """Kanvas transparan s×s berisi kalender (dipakai di zona aman 66% ikon adaptif)."""
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    m = s * 0.25; x0, y0, x1, y1 = m, m * 1.08, s - m, s - m * 0.92
    w = max(2, int(s * 0.045)); r = int(s * 0.06)
    d.rounded_rectangle([x0, y0, x1, y1], radius=r, outline=PUTIH, width=w)
    d.rectangle([x0, y0, x1, y0 + (y1 - y0) * 0.24], fill=PUTIH)          # kepala kalender
    for fx in (0.3, 0.7):                                                    # cincin
        cx = x0 + (x1 - x0) * fx
        d.rounded_rectangle([cx - w * 0.8, y0 - s * 0.06, cx + w * 0.8, y0 + s * 0.04], radius=w, fill=PUTIH)
    # centang lime
    pts = [(x0 + (x1 - x0) * 0.25, y0 + (y1 - y0) * 0.62), (x0 + (x1 - x0) * 0.44, y0 + (y1 - y0) * 0.80),
           (x0 + (x1 - x0) * 0.76, y0 + (y1 - y0) * 0.42)]
    d.line(pts, fill=LIME, width=int(w * 1.6), joint='curve')
    return im

def ikon_penuh(s, bulat=False):
    im = Image.new('RGBA', (s, s), NAVY + (255,))
    k = gambar_kalender(s); im.alpha_composite(k)
    if bulat:
        mask = Image.new('L', (s, s), 0); ImageDraw.Draw(mask).ellipse([0, 0, s - 1, s - 1], fill=255)
        out = Image.new('RGBA', (s, s), (0, 0, 0, 0)); out.paste(im, (0, 0), mask); return out
    return im

UKURAN = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for dpi, s in UKURAN.items():
    d = f'{RES}/mipmap-{dpi}'
    ikon_penuh(s).save(f'{d}/ic_launcher.png')
    ikon_penuh(s, bulat=True).save(f'{d}/ic_launcher_round.png')
    fg = int(s * 108 / 48)                                   # latar depan adaptif 108dp
    gambar_kalender(fg).save(f'{d}/ic_launcher_foreground.png')

for p in glob.glob(f'{RES}/drawable*/splash.png'):           # layar pembuka: ukuran asli dipertahankan
    w, h = Image.open(p).size
    im = Image.new('RGBA', (w, h), NAVY + (255,)); s = int(min(w, h) * 0.45)
    im.alpha_composite(gambar_kalender(s), ((w - s) // 2, (h - s) // 2)); im.convert('RGB').save(p)

with open(f'{RES}/values/ic_launcher_background.xml', 'w') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#13294B</color>\n</resources>\n')
print('OK ikon & splash dibuat')
