# -*- coding: utf-8 -*-
"""app/character/assemble.js와 같은 규칙으로 조립해 한눈에 보는 그림을 만든다(색 바꾸기 빼고).
쓰는 법: python sheet.py heads|stages|small"""
import json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[3]
A = ROOT / 'app' / 'assets' / 'character'
P = json.loads((ROOT / 'app' / 'character' / 'parts.json').read_text(encoding='utf-8'))
js = (ROOT / 'app' / 'character' / 'assemble.js').read_text(encoding='utf-8')
FACE = float(re.search(r"FACE_TARGET = \{ stand: (\d+)", js).group(1))
FIX = {k: float(v) for k, v in re.findall(r"'?([\w-]+)'?: ([\d.]+)", re.search(r"HEAD_FIX = \{([^}]*)\}", js).group(1))}
SINK = float(re.search(r"NECK_SINK = ([\d.]+)", js).group(1))
PT, PS = [float(x) for x in re.search(r"PAD_TOP = ([\d.]+), PAD_SIDE = ([\d.]+)", js).groups()]
FONT = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 22)

SX = {k: [float(x) for x in v.split(',')] for k, v in re.findall(r"(round|slim): \[([\d., ]+)\]", re.search(r"STAGE_SX = \{([^}]*)\}", js).group(1))}
SY = [float(x) for x in re.search(r"STAGE_SY = \[([\d., ]+)\]", js).group(1).split(',')]


def stage_scale(body_id):
    t, st = re.match(r"(?:f-)?(round|slim)-(\d)", body_id).groups()  # ~옷 꼬리는 무시
    return SX[t][int(st) - 1], SY[int(st) - 1]


def compose(body_id, head_id, portrait=False, body_img=None, head_img=None, head_name=None, stage_fx=True):
    """head_id = 헤어. head_img = 얼굴·덧그림까지 얹은 머리(없으면 기본 머리). head_name = 마스크 파일 이름"""
    B, H = P['bodies'][body_id], P['heads'][head_id]
    head_name = head_name or head_id
    body = body_img or Image.open(A / 'body' / f'{body_id}.png'); head = head_img or Image.open(A / 'head' / f'{head_name}.png')
    col = Image.open(A / 'body' / f'{body_id}-collar.png')
    if body_img is not None:   # 색을 바꾼 몸에서 옷깃을 다시 오린다
        cp0 = B['collarPart']; ca = col.getchannel('A')
        col = body_img.crop((cp0['x'], cp0['y'], cp0['x'] + col.width, cp0['y'] + col.height)); col.putalpha(ca)
    W, Hh = B['w'], B['h']; pt, ps = round(Hh * PT), round(W * PS)
    sx, sy = stage_scale(body_id) if stage_fx else (1, 1)
    cx = B['collar'][0]
    tx = lambda x: ps + cx + (x - cx) * sx
    ty = lambda y: pt + Hh - (Hh - y) * sy
    out = Image.new('RGBA', (W + ps * 2, Hh + pt), (0, 0, 0, 0))
    def put(img, x0=0, y0=0):
        im = img.resize((max(1, round(img.width * sx)), max(1, round(img.height * sy))), Image.LANCZOS)
        out.alpha_composite(im, (round(tx(x0)), round(ty(y0))))
    put(body)
    s = FACE / H['faceW'] * FIX.get(head_id, 1)
    hd = head.resize((round(H['w'] * s), round(H['h'] * s)), Image.LANCZOS)
    hpos = (round(tx(B['collar'][0]) - H['neck'][0] * s), round(ty(B['collar'][1]) + Hh * SINK - H['neck'][1] * s))
    out.alpha_composite(hd, hpos)
    cp = B['collarPart']
    put(col, cp['x'], cp['y'])
    hm = Image.open(A / 'head' / f'{head_name}-mask.png').getchannel('R').resize(hd.size)
    hair = hd.copy(); hair.putalpha(Image.fromarray((np.asarray(hd.getchannel('A'), np.float32) * np.asarray(hm, np.float32) / 255).astype(np.uint8)))
    out.alpha_composite(hair, hpos)
    if portrait:
        out = out.crop((0, 0, out.width, int(ty(B['waist']) + Hh * .04)))
    return out

def grid(items, cols, cell, bgc=(248, 236, 222), label=True):
    rows = (len(items) + cols - 1) // cols
    cw, ch = cell
    sheet = Image.new('RGB', (cols * cw, rows * (ch + (30 if label else 0))), bgc)
    d = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(items):
        t = im.copy(); t.thumbnail((cw - 6, ch - 6), Image.LANCZOS)
        x, y = (i % cols) * cw, (i // cols) * (ch + (30 if label else 0))
        sheet.paste(t, (x + (cw - t.width) // 2, y + ch - t.height), t)
        if label: d.text((x + 6, y + ch + 2), name, fill=(60, 50, 40), font=FONT)
    return sheet

if __name__ == '__main__':
    what = sys.argv[1]
    outdir = ROOT / 'art' / '캐릭터만들기'
    if what == 'heads':
        hs = sorted(P['heads'])
        print(len(hs))
        grid([(h, compose('round-3-stand', h)) for h in hs], 7, (260, 420)).save(outdir / '조립시험' / '머리-전부-뚱뚱이3.png')
    if what == 'stages':
        items = []
        for t in ('round', 'slim'):
            for pose in ('stand', 'run'):
                for s in range(1, 6):
                    items.append((f'{t}-{s}-{pose}', compose(f'{t}-{s}-{pose}', sys.argv[2] if len(sys.argv) > 2 else 'bob')))
        grid(items, 5, (300, 440)).save(outdir / '조립시험' / f'단계-{sys.argv[2] if len(sys.argv) > 2 else "bob"}.png')
