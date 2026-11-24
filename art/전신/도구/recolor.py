# -*- coding: utf-8 -*-
"""머리색·피부색 칠하기 시험 (아트 디렉터 방, 2026-11-23).
python art/전신/도구/recolor.py <앱 그림 폴더> <출력 폴더> id...
1) 칠할 자리(마스크)를 그림마다 만든다: <출력>/마스크/<id>.png (R = 머리 0~255, G = 피부 0~255, 부드러운 경계)
2) 머리색 4 × 피부 3 = 12가지를 칠한다: <출력>/칠함/<id>--<머리>-<피부>.webp
칠하는 법(Lab 색 공간): 밝기의 높낮이(주름·명암)는 그대로 두고, 평균 밝기와 색만 옮긴다. app/character/tint.js가 같은 셈을 한다.
"""
import sys, os, json
import numpy as np
import cv2
from PIL import Image

HAIR = {   # 목표: 머리 평균 밝기 L, 명암 폭 배율 g, 색 a·b (Lab)
    'black': None,
    'brown': dict(L=34, g=1.35, a=12, b=20),
    'ash': dict(L=40, g=1.4, a=6, b=13),          # 제미나이: 회색이 아니라 갈색기 있는 애쉬로
    'gray': dict(L=46, g=2.1, a=0, b=2),           # 희끗희끗: 전체 은발이 아니라 어두운 바탕 + 밝은 가닥
}
SKIN_HEX = {'s1': '#f6d3bd', 's2': '#e9b896', 's3': '#c98e68'}
BASE_SKIN = {'m': 's2', 'w': 's1'}


def lab_of_hex(h):
    rgb = np.array([[[int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)]]], np.float32) / 255
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab)[0, 0]


def masks(rgba):
    a = rgba[..., 3].astype(np.float32) / 255
    rgb = rgba[..., :3].astype(np.float32) / 255
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab)
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.sqrt(A * A + B * B)
    hue = np.degrees(np.arctan2(B, A))
    ys, xs = np.nonzero(a > 0.5)
    top, bot = ys.min(), ys.max()
    H = bot - top
    # 피부 후보와 "큰 피부 덩어리"(얼굴·목·팔·다리). 머리 둘레의 작은 살구빛 조각(윤기 가닥)은 피부가 아니다
    skinish = (hue > 15) & (hue < 85) & (C > 12) & (L > 35) & (a > 0.92)
    n, lab_, st, cen = cv2.connectedComponentsWithStats(skinish.astype(np.uint8), 8)
    bigskin = np.zeros(skinish.shape, bool)
    face = None; best = 0
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] > H * H * 0.002:
            ci = lab_ == i
            if L[ci].mean() < 55: continue      # 머리카락의 붉은 윤기 줄기(어둡다)는 피부가 아니다
            bigskin |= ci
            if cen[i][1] < top + H * 0.35 and st[i, cv2.CC_STAT_AREA] > best:
                best = st[i, cv2.CC_STAT_AREA]; face = i
    # 머리 코어: 어둡고(L<40) 파랗지 않은(B>-8) 큰 덩어리 중 위쪽에 있는 것.
    #   눈썹·눈·입처럼 둘레가 대부분 피부인 어두운 덩어리는 얼굴 생김새라 뺀다(feat)
    dark = ((L < 40) & (B > -8) & (a > 0.5)).astype(np.uint8)
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))   # 가는 가닥으로 이어진 눈썹을 떼어 낸다
    n, lab_, st, _ = cv2.connectedComponentsWithStats(dark, 8)
    core = np.zeros_like(dark); feat = np.zeros_like(dark)
    k5 = np.ones((7, 7), np.uint8)
    for i in range(1, n):
        x, y, w_, h_ = st[i, 0], st[i, 1], st[i, 2], st[i, 3]
        if y > top + H * 0.3: continue
        y0, y1, x0, x1 = max(0, y - 6), y + h_ + 6, max(0, x - 6), x + w_ + 6
        comp = (lab_[y0:y1, x0:x1] == i).astype(np.uint8)
        ring = (cv2.dilate(comp, k5) > 0) & (comp == 0)
        skin_frac = bigskin[y0:y1, x0:x1][ring].mean() if ring.any() else 0
        if skin_frac > 0.55 and st[i, cv2.CC_STAT_AREA] < H * H * 0.003:
            feat[y0:y1, x0:x1] |= comp
        elif st[i, cv2.CC_STAT_AREA] > H * H * 0.0015:
            core[lab_ == i] = 1
    featz = cv2.dilate(feat, np.ones((9, 9), np.uint8)) > 0
    # 가장자리 가닥·윤기: 코어 둘레에서, 큰 피부 덩어리·얼굴 범위가 아닌 곳은 밝기에 따라 머리
    zone = cv2.dilate(core, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))) > 0
    # 밝은 살구빛 윤기(묶은 머리의 갈색 띠 등)는 피부 덩어리로 잡혀도, 그 덩어리가 대부분 머리 구역 안에 있으면 머리다
    n3, l3, s3, _ = cv2.connectedComponentsWithStats(bigskin.astype(np.uint8), 8)
    for i in range(1, n3):
        ci = l3 == i
        if zone[ci].mean() > 0.6:
            bigskin[ci] = False
            core[ci] = 1
    zone = cv2.dilate(core, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))) > 0
    notskin = ~cv2.dilate(bigskin.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    hl = zone & (a > 0.05) & notskin & ~featz
    hair = np.maximum(core.astype(np.float32), hl * np.clip((72 - L) / 14, 0, 1))
    # 머리 구역 안의 어두운 살구빛(붉은 윤기 줄기)은 피부 덩어리로 잡혀도 머리로 (L 50 아래는 머리, 56 위는 피부)
    warm = zone & ~featz & (a > 0.05)
    hair = np.maximum(hair, warm * np.clip((56 - L) / 6, 0, 1))
    # 눈썹 지키기: 둘레(지름 약 21px)의 절반 넘게가 피부인 곳은 머리가 아니다(머리선에 붙은 눈썹이 코어에 섞여 들어오는 것을 뺀다)
    #   (둘레 피부 비율로 지우던 2차 방식은 구레나룻·잔머리까지 지워 뺐다. 이제는 눈썹 덩어리(featz)만 지킨다)
    hair = hair * ~featz
    hair = cv2.GaussianBlur(hair, (3, 3), 0.8) * a
    # 피부: 큰 피부 덩어리, 머리가 아닌 곳
    w = np.clip((C - 12) / 8, 0, 1) * bigskin
    w = w * (1 - np.clip(hair * 1.5, 0, 1)) * a
    w = cv2.GaussianBlur(w.astype(np.float32), (3, 3), 0.8)
    return hair.clip(0, 1), w.clip(0, 1), lab


def paint(rgba, hair, skin, lab, hair_id, skin_id, base_skin):
    L, A, B = lab[..., 0].copy(), lab[..., 1].copy(), lab[..., 2].copy()
    t = HAIR[hair_id]
    if t:
        m = hair > 0.5
        Lm, Am, Bm = np.median(L[m]), np.median(A[m]), np.median(B[m])
        nL = t['L'] + (L - Lm) * t['g']
        nA = t['a'] + (A - Am) * 0.4
        nB = t['b'] + (B - Bm) * 0.4
        L = L * (1 - hair) + nL * hair; A = A * (1 - hair) + nA * hair; B = B * (1 - hair) + nB * hair
    if skin_id != base_skin:
        d = lab_of_hex(SKIN_HEX[skin_id]) - lab_of_hex(SKIN_HEX[base_skin])
        d[1:] *= 0.55   # 색(a·b)은 덜 옮긴다: 그대로 옮기면 구릿빛이 당근색으로 뜬다(제미나이)
        L = L + d[0] * skin; A = A + d[1] * skin; B = B + d[2] * skin
    out = cv2.cvtColor(np.dstack([np.clip(L, 0, 100), A, B]).astype(np.float32), cv2.COLOR_Lab2RGB)
    res = rgba.copy()
    res[..., :3] = np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)
    return res


def main():
    src, dst = sys.argv[1], sys.argv[2]
    os.makedirs(dst + '/마스크', exist_ok=True); os.makedirs(dst + '/칠함', exist_ok=True)
    stats = {}
    for i in sys.argv[3:]:
        rgba = np.asarray(Image.open(f'{src}/{i}.webp').convert('RGBA'))
        hair, skin, lab = masks(rgba)
        mk = np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8)
        Image.fromarray(mk, 'RGB').save(f'{dst}/마스크/{i}.png', optimize=True)
        Image.fromarray(mk, 'RGB').save(f'{dst}/마스크/{i}.webp', 'WEBP', quality=85)
        m = hair > 0.5
        L_, A_, B_ = lab[..., 0], lab[..., 1], lab[..., 2]
        stats[i] = [round(float(np.median(L_[m])), 2), round(float(np.median(A_[m])), 2), round(float(np.median(B_[m])), 2)] if m.any() else [20, 0, 0]
        base = BASE_SKIN[i[0]]
        for h in HAIR:
            for s in SKIN_HEX:
                out = paint(rgba, hair, skin, lab, h, s, base)
                Image.fromarray(out, 'RGBA').save(f'{dst}/칠함/{i}--{h}-{s}.webp', 'WEBP', quality=90, method=4)
        print('만듦', i)
    old = json.load(open(dst + '/마스크/stats.json')) if os.path.exists(dst + '/마스크/stats.json') else {}
    old.update(stats); json.dump(old, open(dst + '/마스크/stats.json', 'w'), indent=0)   # 머리 밝기·색의 가운데 값(앱이 칠할 때 쓴다)





def build_app(app_dir='app/assets/character/whole', js='app/character/whole-data.js'):
    """앱용: 전신 그림(큰 것)마다 칠할 자리 지도 <id>-mask.webp(무손실)와 머리 가운데 값을 만든다 → whole-data.js
    python art/전신/도구/recolor.py --app"""
    stats = {}
    old = {}
    if os.path.exists(js):
        t = open(js, encoding='utf-8').read()
        if 'export const GLASSES = ' in t:
            old['GLASSES'] = t.split('export const GLASSES = ', 1)[1].split(';\n', 1)[0]
    ids = sorted(f[:-5] for f in os.listdir(app_dir) if f.endswith('.webp') and not f.endswith(('-s.webp', '-mask.webp', '-glasses.webp', '-glasses-s.webp')))
    for i in ids:
        mp = f'{app_dir}/{i}-mask.webp'
        rgba = np.asarray(Image.open(f'{app_dir}/{i}.webp').convert('RGBA'))
        if os.path.exists(mp) and os.path.getmtime(mp) > os.path.getmtime(f'{app_dir}/{i}.webp') and i in stats:
            continue
        hair, skin, lab = masks(rgba)
        Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(mp, 'WEBP', lossless=True, method=6)
        m = hair > 0.5
        stats[i] = [round(float(np.median(lab[..., c][m])), 2) for c in range(3)] if m.any() else [15, 4, 3]
    with open(js, 'w', encoding='utf-8') as f:
        f.write('// 전신 그림 칠하기 자료 (art/전신/도구/recolor.py --app 이 만든다. 손으로 고치지 않는다)\n')
        f.write('// STATS: 그림마다 머리의 Lab 가운데 값 [L, a, b] (tint.js가 머리색을 옮길 때 쓴다)\n')
        f.write('export const STATS = ' + json.dumps(stats, separators=(',', ':')) + ';\n')
        # 인물 목록: 그림이 있는 인물만(1~5단계 서기·달리기 10장이 모두 있을 때). 시범 2명은 m·w
        sys.path.insert(0, os.path.dirname(__file__)); import jobs
        have = set(ids)
        people = {}
        for pid, P in jobs.P32.items():
            fid = jobs.P32_DONE.get(pid, pid)
            if all(f'{fid}-{st}-{q}' in have for st in range(1, 6) for q in ('stand', 'run')):
                people[fid] = dict(hair=P['hair'], build='a' if P['pre'] == '' else 'b', bodyType=P['body'],
                                   face=P['face'] if fid not in ('m', 'w') else 'f1', beard=bool(P['beard']), skin='s1' if fid == 'w' else 's2')
        f.write('// PEOPLE: 그림이 다 있는 인물 → 헤어·몸 모양·체형(고르는 값과 맞춘다), 얼굴·수염(인물에 나눠 그림), 그린 피부\n')
        f.write('export const PEOPLE = ' + json.dumps(people, ensure_ascii=False, separators=(',', ':')) + ';\n')
        f.write('// GLASSES: 안경 덧그림이 있는 그림 → [x, y, w, h] (큰 그림 좌표). 덧그림 파일 <id>-glasses.webp\n')
        f.write('export const GLASSES = ' + old.get('GLASSES', '{}') + ';\n')
    print('마스크', len(ids))


if __name__ == '__main__':
    if sys.argv[1] == '--app':
        build_app()
    else:
        main()
