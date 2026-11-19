# -*- coding: utf-8 -*-
"""art/캐릭터만들기/한눈에.png 와 작게-한눈에.png 만들기 (assemble.js와 같은 조립·색 바꾸기)."""
import re, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, str(Path(__file__).parent))
from sheet import compose, P, A, ROOT, FONT

HAIR_RAMP = {'black': None, 'brown': [[58, 34, 22], [190, 128, 86]], 'ash': [[62, 56, 52], [186, 176, 166]], 'gray': [[96, 94, 92], [236, 234, 230]]}
SKIN_MUL = {'s1': [1.05, 1.04, 1.05], 's2': None, 's3': [0.86, 0.77, 0.7]}
SMALLF = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 17)


def recolor(im, mask, hair=None, skin=None, shirt=None, shoes=None):
    a = np.asarray(im.convert('RGBA'), np.float32).copy()
    m = np.asarray(mask.convert('RGB').resize(im.size), np.float32) / 255
    rgb = a[..., :3]
    mr, mg, mb = m[..., 0:1], m[..., 1:2], m[..., 2:3]
    if hair:
        L = (rgb * [0.3, 0.59, 0.11]).sum(2, keepdims=True) / 255
        t = np.minimum(1, L / 0.55)
        d0, d1 = np.array(hair[0], np.float32), np.array(hair[1], np.float32)
        rgb += (d0 + (d1 - d0) * t - rgb) * mr
    if shirt is not None:
        rgb += (rgb * np.array(shirt) / 255 - rgb) * mr
    if skin:
        rgb += (rgb * np.array(skin) - rgb) * mg
    if shoes is not None:
        k = np.minimum(1.35, rgb.sum(2, keepdims=True) / 765 * 1.45)
        rgb += (np.array(shoes) * k - rgb) * mb
    a[..., :3] = np.clip(rgb, 0, 255)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def hexrgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def character(look, body_type, stage, pose='stand', top=None, shoes=None, acc=None, stage_fx=True):
    bp = 'stand' if pose == 'portrait' else pose
    body_id = ('f-' if look.get('build') == 'b' else '') + f'{body_type}-{stage}-{bp}'
    hair = look['hair']
    H = P['heads'][hair]
    face = look.get('face', 'f1') if look.get('face', 'f1') in H['faces'] else 'f1'
    hname = hair if face == 'f1' else f'{hair}--{face}'
    patches = []
    if look.get('beard') and 'stubble' in H['patches']: patches.append('stubble')
    if look.get('eyewear') and acc != 'sunglasses' and 'glasses' in H['patches']: patches.append('glasses')
    if acc and acc in H['patches']: patches.append(acc)
    tints = P.get('tints', {})
    sk = SKIN_MUL.get(look.get('skin'))
    hr = HAIR_RAMP.get(look.get('hairColor'))
    body = recolor(Image.open(A / 'body' / f'{body_id}.png'), Image.open(A / 'body' / f'{body_id}-mask.png'), skin=sk,
                   shirt=hexrgb(tints[top]) if top else None, shoes=hexrgb(tints[shoes]) if shoes else None)
    head = recolor(Image.open(A / 'head' / f'{hname}.png'), Image.open(A / 'head' / f'{hname}-mask.png'), hair=hr, skin=sk)
    for k in patches:
        head.alpha_composite(recolor(Image.open(A / 'head' / f'{hair}.{k}.png'), Image.open(A / 'head' / f'{hair}.{k}-mask.png'), hair=hr, skin=sk))
    return compose(body_id, hair, pose == 'portrait', body_img=body, head_img=head, head_name=hname, stage_fx=stage_fx)


def label_grid(rows, cell=(210, 330), title_w=230):
    bgc = (250, 240, 228)
    W = title_w + max(len(r[1]) for r in rows) * cell[0]
    H = len(rows) * (cell[1] + 32)
    sh = Image.new('RGB', (W, H), bgc)
    d = ImageDraw.Draw(sh)
    y = 0
    for title, items in rows:
        d.multiline_text((10, y + cell[1] // 2 - 20), title, fill=(60, 50, 40), font=FONT)
        for i, (name, im) in enumerate(items):
            t = im.copy(); t.thumbnail((cell[0] - 8, cell[1] - 8), Image.LANCZOS)
            x = title_w + i * cell[0]
            sh.paste(t, (x + (cell[0] - t.width) // 2, y + cell[1] - t.height), t)
            d.text((x + 6, y + cell[1] + 4), name, fill=(90, 80, 70), font=SMALLF)
        y += cell[1] + 32
    return sh


def presets():
    src = (ROOT / 'app' / 'character' / 'options.js').read_text(encoding='utf-8')
    i = src.index('export const presets'); j = src.index('];', i)
    out = []
    for line in src[i:j].splitlines():
        if 'look:' not in line: continue
        g = lambda k: (re.search(k + r":\s*('([^']*)'|null)", line).group(2))
        out.append((g('name'), dict(hair=g('hair'), hairColor=g('hairColor'), skin=g('skin'), face=g('face'), build=g('build'), eyewear=bool(g('eyewear')), beard=bool(g('beard'))), g('bodyType')))
    return out


def small_sheet(path, stage_fx=True):
    """높이 120픽셀: 줄마다 한 체형·몸 모양·자세, 칸마다 단계 1~5"""
    ps = presets()
    lk_a = dict(ps[1][1], build='a'); lk_b = dict(ps[0][1], build='b')
    rows = [(t, l, pose) for l in (lk_a, lk_b) for t in ('round', 'slim') for pose in ('stand', 'run')]
    sh = Image.new('RGB', (5 * 100 + 20, len(rows) * 135 + 10), (111, 154, 114))
    for r, (t, l, pose) in enumerate(rows):
        for s in range(1, 6):
            im = character(l, t, s, pose, stage_fx=stage_fx)
            im = im.resize((max(1, round(im.width * 140 / im.height)), 140), Image.LANCZOS)   # 틀(여백 포함) 140 → 몸은 약 120
            im = im.crop(im.getchannel('A').getbbox())
            sh.paste(im, (10 + (s - 1) * 100 + (100 - im.width) // 2, 8 + r * 135 + (128 - im.height)), im)
    sh.save(path)


if __name__ == '__main__':
    import sys as _s
    out = ROOT / 'art' / '캐릭터만들기'
    if len(_s.argv) > 1 and _s.argv[1] == 'small':
        small_sheet(out / '조립시험' / '작게-보조표현없음.png', stage_fx=False)
        small_sheet(out / '작게-한눈에.png', stage_fx=True)
        raise SystemExit

    ps = presets()
    print('완성 캐릭터', len(ps))
    lk_slim, lk_round, lk3 = ps[0][1], ps[1][1], ps[2][1]
    rows = [
        ('완성 캐릭터 8\n(1단계)', [(f'{n}·{"뚱뚱이" if bt == "round" else "삐짝이"}', character(lk, bt, 1)) for n, lk, bt in ps]),
        ('뚱뚱이 1→5 몸 모양 ①', [(f'{s}단계', character(dict(lk_round, build='a'), 'round', s)) for s in range(1, 6)] + [(f'달리기 {s}', character(dict(lk_round, build='a'), 'round', s, 'run')) for s in (1, 3, 5)]),
        ('삐짝이 1→5 몸 모양 ①', [(f'{s}단계', character(dict(lk_round, build='a'), 'slim', s)) for s in range(1, 6)] + [(f'달리기 {s}', character(dict(lk_round, build='a'), 'slim', s, 'run')) for s in (1, 3, 5)]),
        ('뚱뚱이 1→5 몸 모양 ②', [(f'{s}단계', character(dict(lk_slim, build='b'), 'round', s)) for s in range(1, 6)] + [(f'달리기 {s}', character(dict(lk_slim, build='b'), 'round', s, 'run')) for s in (1, 3, 5)]),
        ('삐짝이 1→5 몸 모양 ②', [(f'{s}단계', character(dict(lk_slim, build='b'), 'slim', s)) for s in range(1, 6)] + [(f'달리기 {s}', character(dict(lk_slim, build='b'), 'slim', s, 'run')) for s in (1, 3, 5)]),
        ('얼굴 3·액세서리', [
            ('얼굴 f1', character(dict(lk3, face='f1', eyewear=False), 'round', 3)),
            ('얼굴 f2', character(dict(lk3, face='f2', eyewear=False), 'round', 3)),
            ('얼굴 f3', character(dict(lk3, face='f3', eyewear=False), 'round', 3)),
            ('모자', character(dict(lk_round, face='f1', build='a'), 'slim', 3, acc='cap')),
            ('헤어밴드', character(dict(lk_slim, face='f2'), 'slim', 3, 'run', acc='headband')),
            ('선글라스', character(dict(lk3, face='f3'), 'round', 3, acc='sunglasses')),
            ('몸①+포니테일', character(dict(lk_slim, build='a'), 'slim', 3)),
            ('몸②+짧은머리', character(dict(lk_round, build='b'), 'round', 3)),
        ]),
        ('색·장비\n(코드로 바꿈)', [
            ('머리 검정', character({**lk3, 'hairColor': 'black'}, 'round', 2)),
            ('머리 애쉬', character({**lk3, 'hairColor': 'ash'}, 'round', 2)),
            ('머리 희끗', character({**lk3, 'hairColor': 'gray'}, 'round', 2)),
            ('피부 밝게', character({**lk3, 'skin': 's1'}, 'round', 2)),
            ('피부 구릿빛', character({**lk3, 'skin': 's3'}, 'round', 2)),
            ('상의2·신발2', character(lk3, 'round', 2, top='top-2', shoes='shoes-2')),
            ('상의4·신발3', character(lk3, 'round', 2, top='top-4', shoes='shoes-3')),
            ('상반신', character(lk3, 'round', 2, 'portrait')),
        ]),
    ]
    out = ROOT / 'art' / '캐릭터만들기'
    label_grid(rows).save(out / '한눈에.png')
    small_sheet(out / '작게-한눈에.png', stage_fx=True)
