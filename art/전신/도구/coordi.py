# -*- coding: utf-8 -*-
"""완성 코디 그림 (2026-11-25): 옷 그림 + 신발 색(앱과 같은 셈, 밑창 지도 zone B는 칠하지 않음) + 머리 소품 덧그림(좌표 방식)
  python art/전신/도구/coordi.py <옷키> <인물> <출력.jpg> [--신발 #hex] [--밑창 #hex] [--소품 <소품키>] [--시안 <시안 png>]
명세 outfit 칸에서 값을 넘기는 꼴(공장/코디/코디꼴.md): shoes_hex, sole_hex(없으면 그대로), accessories[].key"""
import sys, os, json, argparse
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kits, acc
from kit_shoes import paint, hex_lab, lab_of


def render(kit, i, shoe=None, sole=None, acc_keys=(), C=None, socks=None, sun=None, gloves=None):
    D = kits.cfg(kit)['dir'] + '앱용/'
    im = np.asarray(Image.open(f'{D}{i}-{kit}.webp').convert('RGBA'))
    if shoe:
        cl = np.asarray(Image.open(f'{D}{i}-{kit}-cloth.webp').convert('RGB')).astype(np.float32) / 255
        zn = np.asarray(Image.open(f'{D}{i}-{kit}-zone.webp').convert('RGB')).astype(np.float32) / 255
        lab = lab_of(im[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
        sh, so = cl[..., 2], zn[..., 2]
        up = sh * (1 - so); sel = up > 0.5
        s = [float(np.median(c[sel])) for c in (L, A, B)] if sel.any() else [80, 0, 0]
        L, A, B = paint(L, A, B, up, hex_lab(shoe), s)
        if sole:
            sel2 = sh * so > 0.5
            s2 = [float(np.median(c[sel2])) for c in (L, A, B)] if sel2.any() else [90, 0, 0]
            L, A, B = paint(L, A, B, sh * so, hex_lab(sole), s2)
        if socks:
            so_m = np.asarray(Image.open(f'{D}{i}-{kit}-mask.webp').convert('RGB'))[..., 2].astype(np.float32) / 255
            sel3 = so_m > 0.5
            if sel3.any():
                s3 = [float(np.median(c[sel3])) for c in (L, A, B)]
                L, A, B = paint(L, A, B, so_m, hex_lab(socks), s3)
        rgb = (np.clip(cv2.cvtColor(np.dstack([L, A, B]).astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
        im = np.dstack([rgb, im[..., 3]])
    out = Image.fromarray(im, 'RGBA')
    if sun and not i.startswith(('m-', 'w-')):      # m·w(옛 표본 인물 9장)는 다시 그릴 때까지 선글라스 없음(본기지 2026-11-25)
        import sunglasses as SG
        rd = f'{SG.F}{sun}/다시그림/앱용/{i}-{sun}.webp'
        if os.path.exists(rd):      # 렌즈가 비었던 것을 2줄이 다시 그린 것: 자기 자리 상자를 쓴다
            bx = json.load(open(f'{SG.F}{sun}/다시그림/자리.json'))[i]; out.alpha_composite(Image.open(rd).convert('RGBA'), (int(round(bx[0])), int(round(bx[1]))))
        else:
            bx = SG.boxes()[i]; out.alpha_composite(Image.open(f'{SG.F}{sun}/앱용/{i}-{sun}.webp').convert('RGBA'), (int(round(bx[0])), int(round(bx[1]))))
    if gloves:      # 장갑 덧그림(2줄, 전신 틀 크기). 없는 그림·팔 위치가 어긋난 8장은 장갑 없이
        gp = f'{acc.F}{gloves}/앱용/{i}-{gloves}.webp'
        bad = json.load(open(f'{acc.F}gloves-navy/어긋남.json')) if os.path.exists(f'{acc.F}gloves-navy/어긋남.json') else []
        if os.path.exists(gp) and i not in bad: out.alpha_composite(Image.open(gp).convert('RGBA'))
    for k in acc_keys: out.alpha_composite(acc.place_one(k, i, C))
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('kit'); ap.add_argument('person'); ap.add_argument('out')
    ap.add_argument('--신발'); ap.add_argument('--밑창'); ap.add_argument('--양말'); ap.add_argument('--선글라스'); ap.add_argument('--장갑'); ap.add_argument('--소품', nargs='*', default=[]); ap.add_argument('--시안')
    a = ap.parse_args()
    C = json.load(open(acc.F + '머리좌표.json'))
    rows = []
    for q in ('stand', 'run'):
        ims = [render(a.kit, f'{a.person}-{s}-{q}', a.신발, a.밑창, a.소품, C, a.양말, a.선글라스, a.장갑) for s in range(1, 6)]
        rows.append([im.resize((im.width // 2, im.height // 2), Image.LANCZOS) for im in ims])
    cw = [max(rows[0][k].width, rows[1][k].width) for k in range(5)]; h = rows[0][0].height
    left = 0; side = None
    if a.시안:
        side = Image.open(a.시안).convert('RGB'); side = side.resize((round(side.width * h * 2 / side.height), h * 2)); left = side.width + 20
    sh = Image.new('RGBA', (left + sum(cw), h * 2), (214, 218, 224, 255))
    if side: sh.paste(side, (0, 0))
    for r, ims in enumerate(rows):
        x = left
        for k, im in enumerate(ims): sh.alpha_composite(im, (x + (cw[k] - im.width) // 2, r * h)); x += cw[k]
    sh.convert('RGB').save(a.out, quality=88); print('코디', a.out)


if __name__ == '__main__':
    main()
