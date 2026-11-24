# -*- coding: utf-8 -*-
"""안경 덧그림 만들기 (아트 디렉터 방, 2026-11-23). 본기지 결정: 안경은 얼굴 둘레 덧그림으로 살린다.
python art/전신/도구/glasses_build.py <기본 원본 폴더> <안경 원본 폴더> [id ...]
- 안경 원본은 Codex "안경만 더하기"(glasses.py)로 기본 원본을 고쳐 그린 것. 둘을 견줘 바뀐 곳(안경) 둘레를 사각형으로 잡고,
  그 안의 안경 그림을 key.py와 같은 자르기·크기로 옮겨 app/assets/character/whole/<id>-glasses.webp 로 저장한다(가장자리는 부드럽게 흐림).
- 자리 [x, y, w, h](큰 그림 1080 좌표)는 app/character/whole-data.js 의 GLASSES 에 적는다.
"""
import sys, os, re, json
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key, FH, BODY, RUN_K, FOOT

APP = 'app/assets/character/whole'
JS = 'app/character/whole-data.js'


def fit_params(alpha, pose):
    ys, xs = np.nonzero(alpha > 24)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    target = FH * BODY * (RUN_K if pose == 'run' else 1)
    k = target / (y1 - y0)
    pad = round(FH * 0.04)
    oy = FH - round(FH * FOOT) - round((y1 - y0) * k)
    return x0, y0, k, pad, oy


def build(base_dir, gl_dir, ids):
    t = open(JS, encoding='utf-8').read()
    cur = json.loads(t.split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])
    for i in ids:
        bp, gp = f'{base_dir}/{i}.png', f'{gl_dir}/{i}.png'
        if not (os.path.exists(bp) and os.path.exists(gp)):
            print('없음', i); continue
        base = np.asarray(key(Image.open(bp)))
        gim = Image.open(gp)
        if gim.size != (base.shape[1], base.shape[0]): gim = gim.resize((base.shape[1], base.shape[0]), Image.LANCZOS)
        gl = np.asarray(key(gim))
        a = base[..., 3]
        ys, xs = np.nonzero(a > 24); top, H = ys.min(), ys.max() - ys.min()
        d = np.abs(base[..., :3].astype(int) - gl[..., :3].astype(int)).sum(-1)
        ch = (d > 90) & (a > 128)
        ch[top + int(H * 0.32):] = False                     # 얼굴 높이 아래는 보지 않는다
        ch = cv2.morphologyEx(ch.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(ch, 8)
        if n < 2: print('안경 못 찾음', i); continue
        big = 1 + np.argsort(-st[1:, cv2.CC_STAT_AREA])[:4]   # 큰 덩어리 몇 개(안경알·다리)
        m = np.isin(lab, big)
        yy, xx = np.nonzero(m)
        bx0, by0, bx1, by1 = xx.min(), yy.min(), xx.max() + 1, yy.max() + 1
        mx, my = int((bx1 - bx0) * 0.25) + 6, int((by1 - by0) * 0.6) + 6
        bx0, by0, bx1, by1 = max(0, bx0 - mx), max(0, by0 - my), min(base.shape[1], bx1 + mx), min(base.shape[0], by1 + my)
        # 덧그림: 안경 그림 조각 + 부드러운 가장자리(사각형 안쪽으로 흐림). 원래 투명한 곳은 그대로 투명
        patch = gl[by0:by1, bx0:bx1].astype(np.float32)
        h, w = patch.shape[:2]
        fe = np.zeros((h, w), np.float32); e = max(4, min(h, w) // 6)
        fe[e:h - e, e:w - e] = 1
        fe = cv2.GaussianBlur(fe, (0, 0), e / 2)
        patch[..., 3] = patch[..., 3] * np.minimum(fe, base[by0:by1, bx0:bx1, 3] / 255.0 + 0.0)
        # 앱 그림 좌표로 옮기기(key.fit과 같은 자르기·크기)
        x0, y0, k, pad, oy = fit_params(a, 'run' if i.endswith('-run') else 'stand')
        ax, ay = (bx0 - x0) * k + pad, (by0 - y0) * k + oy
        aw, ah = w * k, h * k
        img = Image.fromarray(np.clip(patch, 0, 255).astype(np.uint8), 'RGBA').resize((max(1, round(aw)), max(1, round(ah))), Image.LANCZOS)
        img.save(f'{APP}/{i}-glasses.webp', 'WEBP', quality=92)
        cur[i] = [round(ax, 1), round(ay, 1), round(aw, 1), round(ah, 1)]
        print('만듦', i, cur[i])
    t = t.split('export const GLASSES = ', 1)[0] + 'export const GLASSES = ' + json.dumps(cur, separators=(',', ':')) + ';\n'
    open(JS, 'w', encoding='utf-8').write(t)


if __name__ == '__main__':
    b, g = sys.argv[1], sys.argv[2]
    ids = sys.argv[3:] or [f[:-4] for f in sorted(os.listdir(g)) if f.endswith('.png')]
    build(b, g, ids)
