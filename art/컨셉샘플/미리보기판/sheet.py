# -*- coding: utf-8 -*-
"""미리보기 묶음을 app/character/assemble.js와 같은 규칙으로 조립해 한눈에.png를 만든다.
python art/컨셉샘플/미리보기판/sheet.py s4"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
PACK = sys.argv[1] if len(sys.argv) > 1 else 's4'
A = ROOT / 'app' / 'assets' / 'character' / PACK
P = json.loads((ROOT / 'app' / 'character' / 'packs' / f'{PACK}.json').read_text(encoding='utf-8'))
FB = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 24)
SINK, HEAD_K, PT, PS = 0.014, 1.0, 0.18, 0.16
HAIR_RAMP = {'black': None, 'brown': [[58, 34, 22], [190, 128, 86]], 'gray': [[96, 94, 92], [236, 234, 230]]}


def recolor(im, mask, hair=None):
    if not hair: return im
    a = np.asarray(im.convert('RGBA'), np.float32).copy(); m = np.asarray(mask.convert('RGB').resize(im.size), np.float32) / 255
    rgb = a[..., :3]; mr = m[..., 0:1]
    L = (rgb * [0.3, 0.59, 0.11]).sum(2, keepdims=True) / 255; t = np.minimum(1, L / 0.55)
    d0, d1 = np.array(hair[0], np.float32), np.array(hair[1], np.float32)
    rgb += (d0 + (d1 - d0) * t - rgb) * mr
    a[..., :3] = np.clip(rgb, 0, 255); return Image.fromarray(a.astype(np.uint8), 'RGBA')


def compose(body_id, head_id, hair_color=None):
    B, H = P['bodies'][body_id], P['heads'][head_id]
    body = Image.open(A / 'body' / f'{body_id}.png'); col = Image.open(A / 'body' / f'{body_id}-collar.png')
    head = recolor(Image.open(A / 'head' / f'{head_id}.png'), Image.open(A / 'head' / f'{head_id}-mask.png'), HAIR_RAMP.get(hair_color))
    W, Hh = B['w'], B['h']; pt, ps = round(Hh * PT), round(W * PS)
    out = Image.new('RGBA', (W + ps * 2, Hh + pt), (0, 0, 0, 0))
    out.alpha_composite(body, (ps, pt))
    s = B['faceW'] / H['faceW'] * HEAD_K
    hd = head.resize((round(H['w'] * s), round(H['h'] * s)), Image.LANCZOS)
    pos = (round(ps + B['collar'][0] - H['neck'][0] * s), round(pt + B['collar'][1] + Hh * SINK - H['neck'][1] * s))
    out.alpha_composite(hd, pos)
    out.alpha_composite(col, (ps + B['collarPart']['x'], pt + B['collarPart']['y']))
    hm = Image.open(A / 'head' / f'{head_id}-mask.png').getchannel('R').resize(hd.size)   # 머리카락은 옷깃 위에 (앱과 같은 순서)
    hair = hd.copy(); hair.putalpha(Image.fromarray((np.asarray(hd.getchannel('A'), np.float32) * np.asarray(hm, np.float32) / 255).astype(np.uint8)))
    out.alpha_composite(hair, pos)
    return out.crop(out.getchannel('A').getbbox())


def white_edge(im, r=3):
    a = im.getchannel('A').filter(ImageFilter.MaxFilter(r * 2 + 1))
    bg = Image.new('RGBA', im.size, (255, 255, 255, 0)); bg.putalpha(a)
    bg.alpha_composite(im); return bg


def row(items, h, gap=10, bgc=(255, 248, 239)):
    ims = [i.resize((max(1, round(i.width * h / i.height)), h), Image.LANCZOS) for i in items]
    c = Image.new('RGB', (sum(i.width for i in ims) + gap * (len(ims) + 1), h + 2 * gap), bgc)
    x = gap
    for i in ims: c.paste(i, (x, gap), i); x += i.width + gap
    return c


if __name__ == '__main__':
    rows = []
    for pre, hid, label in (('', 'short-up', '몸 모양 1'), ('f-', 'ponytail', '몸 모양 2')):
        for t in ('round', 'slim'):
            rows.append((f'{label} · {t} 서기 1~5', row([compose(f'{pre}{t}-{s}-stand', hid) for s in range(1, 6)], 300)))
            rows.append((f'{label} · {t} 달리기 1~5', row([compose(f'{pre}{t}-{s}-run', hid) for s in range(1, 6)], 260)))
    hairs = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
    rows.append(('헤어 8가지(몸 모양 1·2 섞어)', row([compose(('f-' if i % 2 else '') + 'slim-3-stand', h) for i, h in enumerate(hairs)], 300)))
    rows.append(('안경·수염·머리색', row([compose('round-3-stand', 'short-up-stubble'), compose('round-3-stand', 'side-part-glasses-stubble' if PACK == 's4' else 'side-part-glasses'),
                                          compose('f-round-3-stand', 'bob-glasses'), compose('f-slim-3-stand', 'long-straight', 'brown'),
                                          compose('slim-3-stand', 'short-curly', 'gray')], 300)))
    # 지도 위 작게(높이 96, 흰 테두리)
    mp = Image.open(ROOT / 'tools' / 'minimap' / '견본' / '02-공원순환3km-여성-밝은' / 'feed.png').convert('RGB')
    mp = mp.crop((0, int(mp.height * .3), mp.width, int(mp.height * .3) + 160))
    for i, (pre, t, hid) in enumerate([('', 'round', 'short-up'), ('', 'slim', 'buzz'), ('f-', 'round', 'bob'), ('f-', 'slim', 'ponytail')]):
        for k, s in enumerate((1, 5)):
            im = white_edge(compose(f'{pre}{t}-{s}-run', hid)).resize((1, 1))
            im = white_edge(compose(f'{pre}{t}-{s}-run', hid).resize((round(compose(f'{pre}{t}-{s}-run', hid).width * 96 / compose(f'{pre}{t}-{s}-run', hid).height), 96), Image.LANCZOS), 2)
            mp.paste(im, (30 + (i * 2 + k) * 130, 40), im)
    rows.append(('지도 위 높이 96px (흰 테두리)', mp))
    W = max(r.width for _, r in rows) + 20
    H = sum(r.height + 44 for _, r in rows) + 10
    sh = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(sh); y = 10
    for label, r in rows:
        d.text((10, y), label, fill=(40, 30, 20), font=FB); sh.paste(r, (10, y + 36)); y += r.height + 44
    out = ROOT / 'art' / '컨셉샘플' / '미리보기판' / ('한눈에.png' if PACK == 's4' else f'한눈에-{PACK}.png')
    sh.save(out); print(out)
