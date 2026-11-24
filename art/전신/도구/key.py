# -*- coding: utf-8 -*-
"""초록 단색 배경 지우기 + 앱 그림 만들기 (아트 디렉터 방, 2026-11-22). 기준: design/G4-그림결-기준표.md
python art/전신/도구/key.py <원본 폴더> <앱 폴더> [id ...]
- 배경색은 그림 네 귀퉁이에서 잰다(#00B140 근처). 색 거리로 부드러운 알파를 만들고(문턱 두 개 사이를 매끄럽게),
  가장자리의 초록 번짐을 빼고(despill: G를 max(R,B) 쪽으로 누름), 바깥에 붙은 작은 찌꺼기 덩어리를 지운다.
- 잘라 맞추기: 알파 범위로 자르고, 서기는 높이 H, 달리기는 H*RUN_K로 맞춘 뒤 정해진 틀(가로 W, 세로 FH) 가운데·발 아래 맞춤.
  → 모든 인물·단계·동작의 그림이 같은 틀이라 앱은 크기만 정하면 된다. 몸 아래 그림자는 그리지 않는다(앱 코드가 그림).
- 결과: <id>.webp (틀 높이 FH, 기기 배율 3에서 화면 높이 약 340px까지 흐리지 않음), <id>-s.webp (높이 FH/3, 지도·대결용)
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter
import cv2

FW, FH = 720, 1080          # 틀 (2:3). 몸은 틀 높이의 BODY 만큼
BODY = 0.85                 # 옛 한 장 완성 그림(full/)과 같은 비율: 위 약 14% 여백
RUN_K = 0.97                # 달리기는 무릎을 굽혀 서기보다 조금 낮다
FOOT = 0.015                # 발 아래 여백(틀 높이 비율)


def key(im):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    corners = np.concatenate([a[:12, :12].reshape(-1, 3), a[:12, -12:].reshape(-1, 3), a[-12:, :12].reshape(-1, 3), a[-12:, -12:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    # 배경의 주된 채널(초록 #00B140이면 G, 파랑 #0047BB면 B)을 k로 두고 같은 방식으로 지운다
    kk = int(np.argmax(bg)); o1, o2 = [c for c in range(3) if c != kk]
    G = a[..., kk]; R, B = a[..., o1], a[..., o2]
    # "배경색스러움": 주 채널이 다른 두 채널보다 얼마나 큰가 + 배경색과의 거리
    greenness = G - np.maximum(R, B)
    bg_g = bg[kk] - max(bg[o1], bg[o2])
    dist = np.sqrt(((a - bg) ** 2).sum(-1))
    t_g = np.clip((bg_g * 0.62 - greenness) / (bg_g * 0.42), 0, 1)     # 배경스러움이 배경의 62% 아래면 몸 쪽
    t_d = np.clip((dist - 40) / 70, 0, 1)
    alpha = np.maximum(t_g, t_d * (greenness < bg_g * 0.5))
    alpha = np.clip(alpha, 0, 1)
    # 찌꺼기: 가장 큰 덩어리(사람)와 그에 붙은 것만
    m = (alpha > 0.5).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        keep = np.isin(lab, [i for i in range(1, n) if i == big or stats[i, cv2.CC_STAT_AREA] > stats[big, cv2.CC_STAT_AREA] * 0.02])
        keep = cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        alpha = alpha * keep
    # 가장자리 1px 다듬기
    al = cv2.GaussianBlur(alpha.astype(np.float32), (3, 3), 0.6)
    alpha = np.where(alpha > 0.98, 1.0, al)
    # despill: 반투명·가장자리의 초록 기를 누른다
    lim = np.maximum(R, B) * 1.02
    G2 = np.where(G > lim, lim + (G - lim) * (1 - np.clip(1 - alpha, 0, 1)) * 0.15, G)
    # 가장자리 근처(알파<1)는 더 세게
    edge = alpha < 0.999
    lim2 = (R + B) / 2 * 1.04 + 2
    G2 = np.where(edge & (G > lim2), lim2, G2)
    ch = [None] * 3; ch[kk] = G2; ch[o1] = R; ch[o2] = B
    out = np.dstack(ch + [alpha * 255]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def fit(im, pose):
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(bb)
    target = FH * BODY * (RUN_K if pose == 'run' else 1)
    k = target / im.height
    im = im.resize((max(1, round(im.width * k)), round(im.height * k)), Image.LANCZOS)
    pad = round(FH * 0.04)      # 가로는 몸 폭 + 양옆 여백(옛 조립 그림처럼 폭이 몸마다 다르다)
    can = Image.new('RGBA', (im.width + pad * 2, FH), (0, 0, 0, 0))
    x = pad
    y = FH - round(FH * FOOT) - im.height
    can.alpha_composite(im, (x, y))
    return can


def fit_item(im, size=384, fill=0.88):
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(bb)
    k = size * fill / max(im.width, im.height)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    can = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    can.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return can


def main():
    if sys.argv[1] == '--item':   # 상점 아이템: python key.py --item <원본 폴더> <앱 폴더> [id ...] → <id>.webp 384², <id>-s.webp 192²
        src, dst = sys.argv[2], sys.argv[3]
        ids = sys.argv[4:] or [f[:-4] for f in sorted(os.listdir(src)) if f.endswith('.png')]
        for i in ids:
            im = fit_item(key(Image.open(os.path.join(src, i + '.png'))))
            im.save(os.path.join(dst, i + '.webp'), 'WEBP', quality=90, method=6)
            im.resize((192, 192), Image.LANCZOS).save(os.path.join(dst, i + '-s.webp'), 'WEBP', quality=90, method=6)
            print('만듦', i)
        return
    src, dst = sys.argv[1], sys.argv[2]
    os.makedirs(dst, exist_ok=True)
    ids = sys.argv[3:] or [f[:-4] for f in sorted(os.listdir(src)) if f.endswith('.png')]
    for i in ids:
        p = os.path.join(src, i + '.png')
        if not os.path.exists(p):
            print('없음', i); continue
        pose = 'run' if i.endswith('-run') else 'stand'
        im = fit(key(Image.open(p)), pose)
        im.save(os.path.join(dst, i + '.webp'), 'WEBP', quality=90, method=6)
        im.resize((im.width // 3, im.height // 3), Image.LANCZOS).save(os.path.join(dst, i + '-s.webp'), 'WEBP', quality=90, method=6)
        print('만듦', i, im.size)


if __name__ == '__main__':
    main()
