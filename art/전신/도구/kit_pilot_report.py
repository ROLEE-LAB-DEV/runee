# -*- coding: utf-8 -*-
# 싱글렛 시범 점검·비교판: python art/전신/도구/kit_pilot_report.py
import sys, os, json, random
sys.path.insert(0, 'art/전신/도구')
import numpy as np, cv2
from PIL import Image, ImageDraw
import kit_compose as K
import recolor as R
from key import key
D = 'art/전신/싱글렛시범/'
CASES = [('f-round-long-straight', 1, 'run', 'f-round-1-run', 'f-round-buzz-1-run'),
         ('slim-short-up', 5, 'stand', 'slim-5-stand', 'slim-buzz-5-stand'),
         ('w', 5, 'run', 'f-slim-5-run', 'f-slim-buzz-5-run')]
BG = (236, 238, 242)
def crop(im, top=0.0, bot=1.0):
    bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox(); im = im.crop(bb)
    return im.crop((0, int(im.height * top), im.width, int(im.height * bot)))
# 비교판 (섞음)
random.seed(1124); rows = []; ans = []
for pid, st, pose, plate, src in CASES:
    i = f'{pid}-{st}-{pose}'
    sw = random.random() < 0.5; pair = ('대조', '붙임') if sw else ('붙임', '대조'); rows.append((i, pair)); ans.append(f'{i}: 왼쪽={pair[0]} 오른쪽={pair[1]}')
for name, H in (('꾸미기', 768), ('카드', 360)):
    cw = int(H * 0.9)
    W = Image.new('RGB', (cw * 2 * 3 + 40, H + 30), BG)
    for k, (i, pair) in enumerate(rows):
        for j, kind in enumerate(pair):
            im = key(Image.open(f'{D}대조/{i}.png')) if kind == '대조' else Image.open(f'{D}합성/{i}.png').convert('RGBA')
            im = crop(im); sc = (H - 10) / im.height; im = im.resize((max(1, int(im.width * sc)), H - 10), Image.LANCZOS)
            W.paste(im, (k * (cw * 2 + 20) + j * cw + (cw - im.width) // 2, 20), im)
        ImageDraw.Draw(W).text((k * (cw * 2 + 20) + 4, 4), str(k + 1), fill=(60, 60, 60))
    W.save(f'{D}비교판/비교판-{name}.png')
open(D + '비교판/정답표.txt', 'w', encoding='utf-8').write('\n'.join(ans) + '\n')
# 1:1 확대 점검판 (위쪽 45%: 붙임 | 대조)
tiles = []
for pid, st, pose, plate, src in CASES:
    i = f'{pid}-{st}-{pose}'
    for im in (Image.open(f'{D}합성/{i}.png').convert('RGBA'), key(Image.open(f'{D}대조/{i}.png'))):
        bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im); bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
        tiles.append(bg.convert('RGB').crop((bb[0], bb[1], bb[2], bb[1] + int((bb[3] - bb[1]) * 0.45))))
W = sum(t.width for t in tiles); c = Image.new('RGB', (W, max(t.height for t in tiles)), (255, 255, 255)); x = 0
for t in tiles: c.paste(t, (x, 0)); x += t.width
c.save(D + '비교판/점검판-1대1.png')
# 피부 3색 (붙임 3장 × 3색)
sheet = []
for pid, st, pose, plate, src in CASES:
    i = f'{pid}-{st}-{pose}'
    rgba = np.asarray(Image.open(f'{D}합성/{i}.png').convert('RGBA'))
    hm, sk, lab = R.masks(rgba)
    row = []
    for s in ('s1', 's2', 's3'):
        out = R.paint(rgba, np.zeros_like(hm), sk, lab, 'black', s, 's2')
        im = Image.fromarray(out, 'RGBA'); bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im); bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
        row.append(bg.convert('RGB').crop((bb[0], bb[1], bb[2], bb[1] + int((bb[3] - bb[1]) * 0.45))))
    sheet.append(row)
Wd = max(sum(t.width for t in r) for r in sheet); c = Image.new('RGB', (Wd, sum(max(t.height for t in r) for r in sheet)), (255, 255, 255)); y = 0
for r in sheet:
    x = 0
    for t in r: c.paste(t, (x, y)); x += t.width
    y += max(t.height for t in r)
c.save(D + '점검/피부3색.png')
# 수치
res = {}
def width_profile(a):
    ys = np.nonzero(a.any(1))[0]; top, bot = ys.min(), ys.max(); H = bot - top
    return [int(a[int(top + H * f)].sum()) for f in (0.30, 0.38, 0.46, 0.54, 0.62)]
for pid, st, pose, plate, src in CASES:
    i = f'{pid}-{st}-{pose}'
    comp = np.asarray(Image.open(f'{D}합성/{i}.png').convert('RGBA'))
    ctl = np.asarray(key(Image.open(f'{D}대조/{i}.png')))
    base = np.asarray(key(Image.open(K.donor_path(pid, st, pose))))
    pl = np.asarray(key(Image.open(f'{D}판원본/{plate}.png'))); ps = np.asarray(key(Image.open(f'art/전신/원본-32/{src}.png')))
    r = {}
    # 몸 폭: 판(옷 입힌 그림) vs 판 바탕 원본(같은 몸, 기본 티)·대조 vs 인물 원본, 몸통~허벅지 5줄
    wp, wo = width_profile(pl[..., 3] > 127), width_profile(ps[..., 3] > 127)
    wc, wb = width_profile(ctl[..., 3] > 127), width_profile(base[..., 3] > 127)
    r['몸폭_판/원본'] = [round(a / b, 3) for a, b in zip(wp, wo)]
    r['몸폭_대조/원본'] = [round(a / b, 3) for a, b in zip(wc, wb)]
    # 옛 옷 흔적: 위쪽 40%에서 채도 낮은 중간 회색(보랏빛 포함) 픽셀 (흰 테두리 L>82·시계 L<30 제외)
    lab = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    ys = np.nonzero(comp[..., 3] > 127)[0]; top, H = ys.min(), ys.max() - ys.min()
    gray = (np.hypot(lab[..., 1], lab[..., 2]) < 10) & (lab[..., 0] > 32) & (lab[..., 0] < 78) & (comp[..., 3] > 127); gray[int(top + H * 0.40):] = False
    r['옛옷흔적_픽셀'] = int(gray.sum())
    # 갇힌 투명 구멍(머리·어깨 둘레, 위쪽 40%)
    solid = (comp[..., 3] > 127).astype(np.uint8); ff = solid.copy(); cv2.floodFill(ff, np.zeros((solid.shape[0] + 2, solid.shape[1] + 2), np.uint8), (0, 0), 2)
    holes = (ff == 0); holes[int(top + H * 0.40):] = False
    r['갇힌구멍_픽셀'] = int(holes.sum())
    # 이음선 색: 목 가운데 열의 Lab 가운데값 위/아래 (이음선 y_cut 기준 ±14px)
    inf = json.load(open(D + '점검/시범-값.json'))[i]; yc = int(inf['y_cut'])
    ys2, xs2 = np.nonzero((comp[..., 3] > 127)[yc - 40:yc + 40]); 
    cx = int(np.median(np.nonzero((comp[yc, :, 3] > 127) & (np.hypot(lab[yc, :, 1], lab[yc, :, 2]) > 8))[0])) if ((comp[yc, :, 3] > 127)).any() else comp.shape[1] // 2
    up = lab[yc - 18:yc - 4, cx - 25:cx + 25].reshape(-1, 3); dn = lab[yc + 4:yc + 18, cx - 25:cx + 25].reshape(-1, 3)
    r['이음선_Lab차(위-아래)'] = [round(float(np.median(up[:, c]) - np.median(dn[:, c])), 2) for c in range(3)]
    r['피부이동'] = inf['skin_shift']
    res[i] = r
json.dump(res, open(D + '점검/시범-점검값.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
