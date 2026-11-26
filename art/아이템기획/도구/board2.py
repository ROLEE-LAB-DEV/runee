# -*- coding: utf-8 -*-
# 2차 계열별 시안판 (2026-11-25 디자인 방): python art/아이템기획/도구/board2.py
#   계열마다: 3단계 4벌 + 첫 벌의 1·5단계, 아래에 카드 크기(높이 100px) 줄 → art/아이템기획/시안판-2차-<계열>.png
#   소품 단독 4장 → art/아이템기획/시안판-2차-소품.png
#   배경 지우기는 테두리에 이어진 초록만 지운다(올리브·민트 옷이 같이 지워지지 않게).
import importlib.util, os
from PIL import Image, ImageDraw, ImageFont
import numpy as np, cv2
spec = importlib.util.spec_from_file_location('s2', 'art/아이템기획/도구/sketch2.py'); s2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(s2)
D = 'art/아이템기획/시안2/'
SHORT = {'m': '미니멀', 'c': '컬러블록', 'r': '레트로', 'n': '야간', 'g': '트레일', 's': '크루', 'd': '레이스', 'h': '계절'}

def load(path):
    a = np.array(Image.open(path).convert('RGBA')).astype(np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    green = g - np.maximum(r, b)
    edge = np.concatenate([a[0, :, :3], a[-1, :, :3], a[:, 0, :3], a[:, -1, :3]])
    key = np.median(edge, axis=0)
    dist = np.abs(a[..., :3] - key).sum(-1)
    cand = ((dist < 110) & (green > 35)).astype(np.uint8)  # 배경 초록과 가까운 색만(민트·올리브 옷은 남김)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    bg |= (np.abs(a[..., :3] - key).sum(-1) < 70) & (green > 60)  # 팔과 몸 사이처럼 갇힌 초록
    bg = cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)  # 가장자리 한 줄
    alpha = np.where(bg, np.clip(255 - (green - 20) * 6, 0, 255), 255)
    a[..., 3] = alpha
    spill = bg & (green > 0)
    a[..., 1] = np.where(spill, np.maximum(r, b), a[..., 1])
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    return im.crop(im.getbbox())

F = 'C:/Windows/Fonts/malgunbd.ttf'; F2 = 'C:/Windows/Fonts/malgun.ttf'
ft, fn, fs = ImageFont.truetype(F, 38), ImageFont.truetype(F, 25), ImageFont.truetype(F2, 19)

def family(fk):
    keys = [k for k in s2.O if k[0] == fk]
    first = [k for k in s2.STAGE_KEYS if k[0] == fk][0]
    cells = [(k, f'{s2.O[k][0]}', '3단계') for k in keys] + [(f'{first}-s1', s2.O[first][0], '1단계(처음 몸)'), (f'{first}-s5', s2.O[first][0], '5단계')]
    CW, IH = 290, 480
    W = 40 + len(cells) * CW; H = 120 + IH + 110 + 180
    bd = Image.new('RGB', (W, H), '#f5f3ee'); d = ImageDraw.Draw(bd)
    d.text((40, 28), f'runee 2차 시안 · {s2.FAM[fk]} · 같은 사람(여성형 둥근 몸·단발)', font=ft, fill='#222')
    y = 100
    for i, (k, name, st) in enumerate(cells):
        x = 40 + i * CW
        stage = st != '3단계'
        d.rounded_rectangle((x, y, x + CW - 16, y + IH + 100), 16, fill='#ffffff', outline='#e0a96d' if stage else '#9db0e8', width=2)
        im = load(D + k + '.png'); s = IH / im.height; im = im.resize((int(im.width * s), IH), Image.LANCZOS)
        bd.paste(im, (x + (CW - 16 - im.width) // 2, y + 10), im)
        d.text((x + 12, y + IH + 22), f'{k}  {name}', font=fn, fill='#222')
        d.text((x + 12, y + IH + 58), st, font=fs, fill='#a5642a' if stage else '#666')
        t = im.resize((int(im.width * 100 / im.height), 100), Image.LANCZOS)
        bd.paste(t, (x + 20, H - 140), t)
    d.text((40, H - 175), '카드 크기(높이 100px)', font=fs, fill='#444')
    out = f'art/아이템기획/시안판-2차-{SHORT[fk]}.png'
    bd.save(out, optimize=True); return out

def acc():
    names = {'acc1': '캡(작은 runee) · 라임 바이저 · 스포츠 선글라스 · 테리 헤어밴드',
             'acc2': '러닝 비니 · 얇은 장갑 · 쿨 팔토시 · 크루 양말 3색',
             'acc3': '신발 배색 4: 오트·브라운 / 코발트·라임 / 블랙·반사 / 코랄 레이스',
             'acc4': '버킷햇 · 넥게이터 · 헤드램프 · 카프 슬리브'}
    T = 620
    bd = Image.new('RGB', (40 + 2 * (T + 30), 110 + 2 * (T + 70)), '#f5f3ee'); d = ImageDraw.Draw(bd)
    d.text((40, 28), 'runee 2차 시안 · 소품·신발 단독 16개 (덧그림 B급 후보)', font=ft, fill='#222')
    for i, k in enumerate(['acc1', 'acc2', 'acc3', 'acc4']):
        x, y = 40 + (i % 2) * (T + 30), 100 + (i // 2) * (T + 70)
        im = Image.open(D + k + '.png').convert('RGB'); im.thumbnail((T, T - 20))
        bd.paste(im, (x + (T - im.width) // 2, y)); d.text((x, y + T - 10), f'{k}  {names[k]}', font=fs, fill='#222')
    out = 'art/아이템기획/시안판-2차-소품.png'; bd.save(out, optimize=True); return out

if __name__ == '__main__':
    for fk in SHORT: print(family(fk))
    print(acc())
