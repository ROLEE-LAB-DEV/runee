# -*- coding: utf-8 -*-
"""머리 좌표 (2026-11-25 소품 좌표 방식): python art/전신/도구/head_coords.py [id ...] → art/전신/공장/소품/머리좌표.json
기본 전신 그림 320장(app/assets/character/whole/<id>.webp, 지도 -mask: R 머리카락, G 피부)에서 인물·단계·자세마다 한 번 뽑는다.
옷 그림의 머리는 기본 그림에서 오려 같은 자리에 얹으므로(안경 상자를 그대로 쓰는 것과 같은 까닭) 모든 옷에 같은 좌표를 쓴다.
칸: eye=[x,y] 눈 줄 가운데(안경 상자 가운데), top=머리 꼭대기 y, fy=이마 줄 y(꼭대기와 눈 사이 가운데), fl·fr=이마 줄의 머리 왼·오른 끝 x, w=fr-fl,
    face_w=얼굴 피부 폭(눈 줄), tilt=얼굴 기울기(도, 얼굴 피부 덩어리 주축, 오른쪽 아래로 숙이면 +), hair_back=뒤통수 쪽 머리카락이 이마 줄보다 얼마나 뒤로 나왔나(px)"""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

W = 'app/assets/character/whole/'
OUT = 'art/전신/공장/소품/머리좌표.json'


def glasses():
    t = open('app/character/whole-data.js', encoding='utf-8').read()
    return json.loads(t.split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])


def coords(i, gbox=None):
    """kit_compose.face_geom(합성에 쓰는 얼굴 찾기)로 얼굴 가운데·가장 넓은 줄·얼굴 폭, 머리 지도로 꼭대기·이마 줄 폭"""
    import kit_compose as KC
    rgba = np.asarray(Image.open(f'{W}{i}.webp').convert('RGBA'))
    a = rgba[..., 3] > 127
    mk = np.asarray(Image.open(f'{W}{i}-mask.webp').convert('RGB')).astype(np.float32) / 255
    hair, skin = mk[..., 0] > 0.4, mk[..., 1] > 0.5
    g, _, _, face = KC.face_geom(rgba)
    cx, cy, fw = g['cx'], g['y'], g['w']
    head = (hair | face) & a
    cols = slice(max(0, int(cx - 0.9 * fw)), int(cx + 0.9 * fw))
    hc = head[:, cols]; ys = np.nonzero(hc.any(1))[0]
    top = int(ys.min())
    fy = (top + cy) / 2
    r = np.nonzero(head[int(fy), :])[0]
    r = r[(r > cx - 1.6 * fw) & (r < cx + 1.6 * fw)]
    fl, fr = (float(r.min()), float(r.max())) if len(r) else (cx - fw / 2, cx + fw / 2)
    fc = head[:, max(0, int(cx - 0.35 * fw)):int(cx + 0.5 * fw)]; top_front = int(np.nonzero(fc.any(1))[0].min())     # 앞머리 쪽 꼭대기(뒤로 묶은 머리 제외)
    fm = head[:, max(0, int(cx - 0.65 * fw)):int(cx + 0.5 * fw)]; top_mid = int(np.nonzero(fm.any(1))[0].min())      # 정수리 뒤쪽까지(묶은 머리 끝은 대개 더 뒤)
    return dict(top_mid=top_mid, top_front=top_front, cx=round(float(cx), 1), cy=round(float(cy), 1), face_w=round(float(fw), 1), face_top=round(float(g['top']), 1), top=top, fy=round(float(fy), 1),
                fl=round(fl, 1), fr=round(fr, 1), w=round(fr - fl, 1), size=list(Image.open(f'{W}{i}.webp').size))


if __name__ == '__main__':
    G = glasses()
    ids = sys.argv[1:] or sorted(G)
    old = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) and sys.argv[1:] else {}
    for i in ids: old[i] = coords(i, G[i])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(old, open(OUT, 'w', encoding='utf-8'), indent=0)
    w = np.array([v['w'] / v['face_w'] for v in old.values()]); h = np.array([(v['cy'] - v['top']) / v['face_w'] for v in old.values()])
    print('머리 좌표', len(old), '머리폭/얼굴폭', round(w.min(), 2), round(w.max(), 2), '꼭대기~얼굴줄/얼굴폭', round(h.min(), 2), round(h.max(), 2))
