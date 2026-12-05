# -*- coding: utf-8 -*-
"""달리기 컷(가운데 run-mid·둘째 run2)을 32명 × 5단계로 합성한다 (2026-12-05 밤, 본기지 지시 "모든 컷 진행").
처음판(사용자가 폰에서 가장 낫다고 한 판, restore_first.py)과 같은 길: 체형별 몸 판(달리기2컷/판원본/<몸>-buzz-<단계>-<컷>.png)에
인물 본인의 원본 머리·목을 맨목 방식(kit_compose.compose mode='bare')으로 얹고 앱 틀로 맞춘다. 컷마다 티·반바지·피부 색을 그 인물의 첫 컷(앱 -run)에 맞춘다(app_bundle3.py 규칙, ΔE 2.5 넘을 때만).
python -I art/점검/체격별헤어8/도구/cut_bundle.py [인물 ...] [--단계=1,3]
 출력: art/전신/달리기2컷/앱용-전체/<id>{,-s,-mask,-cloth,-zone}.webp + 자료.json·측정.json(있으면 합침). 끝나면 fix_cloth(신발 지도 고침)를 같은 폴더에 돌린다.
 앱에 넣기: node tools/smoke/run-cuts-import.mjs art/전신/달리기2컷/앱용-전체"""
import sys, os, json, re, subprocess
sys.path.insert(0, 'art/전신/도구')
import numpy as np, cv2
from PIL import Image
import kit_compose as K, jacket_compose as J, cloth as CL
from recolor import masks

R = 'art/전신/'; O = os.environ.get('CUT_OUT', R + '달리기2컷/앱용-전체/'); APP = 'app/assets/character/whole/'; PL = R + '달리기2컷/판원본/'
NEW = 'art/점검/체격별헤어8/원본/'
FIXED = {'f-slim-buzz-3-run': 'art/점검/체격별헤어8/판원본고침/f-slim-buzz-3-run.png'}   # 망가진 원본(615×1080) 대신 고친 판
os.makedirs(O, exist_ok=True)

_orig_donor = K.donor_path
def donor(pid, st, pose):
    p = f'{NEW}{pid}-{st}-{pose}.png'
    return p if os.path.exists(p) else _orig_donor(pid, st, pose)
K.donor_path = donor

PEOPLE = json.loads(re.search(r'export const PEOPLE = (\{.*?\});', open('app/character/whole-data.js', encoding='utf-8').read(), re.S).group(1))
BODY = {('round', 'a'): 'round', ('slim', 'a'): 'slim', ('round', 'b'): 'f-round', ('slim', 'b'): 'f-slim'}
CUTS = ['run-mid', 'run2']


def body_src(body, st):
    k = f'{body}-buzz-{st}-run'
    return FIXED.get(k, f'{R}원본-32/{k}.png')


def ref_of(old):
    t, b, s, _, _ = CL.cloth_masks(old); hair, skin, lab = masks(old)
    med = lambda m: np.median(lab[..., :3][m > .5], 0) if (m > .5).sum() > 200 else None
    return dict(top=med(t), bot=med(b), skin=med(skin))


def adjust(rgba, ref):
    t, b, s, _, _ = CL.cloth_masks(rgba); hair, skin, lab = masks(rgba)
    out = lab.copy().astype(np.float32); info = {}
    for nm, m in (('top', t), ('bot', b), ('skin', skin)):
        if ref[nm] is None or (m > .5).sum() < 200: continue
        cur = np.median(lab[..., :3][m > .5], 0); d = ref[nm] - cur; de = float(np.linalg.norm(d)); info[nm] = round(de, 1)
        if de > 2.5:
            soft = cv2.GaussianBlur((m > .5).astype(np.float32), (5, 5), 1.0) * (rgba[..., 3] / 255.0) * (1 - np.clip(hair * 1.5, 0, 1) if nm == 'skin' else 1)
            for c in range(3): out[..., c] += d[c] * soft
    rgb = np.clip(cv2.cvtColor(out, cv2.COLOR_Lab2RGB) * 255, 0, 255).astype(np.uint8)
    o = rgba.copy(); o[..., :3] = np.where(rgba[..., 3:4] > 0, rgb, rgba[..., :3]); return o, info


def one(pid, st, cut, stats, cstats, rows):
    p = PEOPLE[pid]; body = BODY[(p['bodyType'], p['build'])]
    old = Image.open(f'{APP}{pid}-{st}-run.webp'); a_old = np.asarray(old.convert('RGBA')); osz = old.size
    comp, pw, inf, dk, hair_d, (M, s) = K.compose(pid, st, 'run', PL + f'{body}-buzz-{st}-{cut}.png', body_src(body, st), 0.10, mode='bare')
    can, tf = J.to_app(comp, dk, 'run', osz); kx, ky, ox, oy = tf
    al = comp[..., 3] > 24; xs = np.nonzero(al.any(0))[0]
    left_out = max(0.0, -(xs.min() * kx + ox)); right_out = max(0.0, (xs.max() * kx + ox) - osz[0])
    rgba, info = adjust(np.asarray(can), ref_of(a_old)); can = Image.fromarray(rgba, 'RGBA')
    i = f'{pid}-{st}-{cut}'
    can.save(O + f'{i}.webp', 'WEBP', quality=85, method=6)
    can.resize((can.width // 3, can.height // 3), Image.LANCZOS).save(O + f'{i}-s.webp', 'WEBP', quality=80, method=6)
    hair, skin, lab = masks(rgba)
    Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(O + f'{i}-mask.webp', 'WEBP', lossless=True, method=6)
    t, b, sh, zt, zb = CL.cloth_masks(rgba)
    Image.fromarray((np.dstack([t, b, sh]) * 255).astype(np.uint8), 'RGB').save(O + f'{i}-cloth.webp', 'WEBP', lossless=True, method=6)
    Image.fromarray((np.dstack([zt, zb, np.zeros_like(zt)]) * 255).astype(np.uint8), 'RGB').save(O + f'{i}-zone.webp', 'WEBP', lossless=True, method=6)
    mh = hair > 0.5
    stats[i] = [round(float(np.median(lab[..., c][mh])), 2) for c in range(3)] if mh.any() else [15, 4, 3]
    labc = CL.lab_of(rgba[..., :3]); cl = np.dstack([t, b, sh]); zn = np.dstack([zt, zb, np.zeros_like(zt)])
    regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
    cstats[i] = [([round(float(np.median(labc[..., c][m > 0.5])), 1) for c in range(3)] if (m > 0.5).any() else None) for m in regs]
    ga = K.face_geom(a_old)[0]; gb = K.face_geom(rgba)[0]
    rows.append(dict(id=i, 크기=list(osz), 왼쪽잘림px=round(left_out, 1), 오른쪽잘림px=round(right_out, 1), 머리dx=round(gb['cx'] - ga['cx'], 1), 머리dy=round(gb['y'] - ga['y'], 1),
                     얼굴폭비=round(gb['w'] / ga['w'], 3), 발바닥y=int(np.nonzero(rgba[..., 3] > 24)[0].max()), 첫컷발바닥y=int(np.nonzero(a_old[..., 3] > 24)[0].max()),
                     정수리y=int(np.nonzero(rgba[..., 3] > 24)[0].min()), 첫컷정수리y=int(np.nonzero(a_old[..., 3] > 24)[0].min()), 색차보정ΔE=info))
    return i


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    stages = [1, 2, 3, 4, 5]
    for a in sys.argv[1:]:
        if a.startswith('--단계='): stages = [int(x) for x in a.split('=', 1)[1].split(',')]
    people = args or list(PEOPLE)
    stats, cstats, rows, done, bad = {}, {}, [], [], []
    for pid in people:
        for st in stages:
            for cut in CUTS:
                try:
                    done.append(one(pid, st, cut, stats, cstats, rows)); r = rows[-1]
                    print(r['id'], '머리dx', r['머리dx'], 'dy', r['머리dy'], '얼굴폭비', r['얼굴폭비'], '잘림', r['왼쪽잘림px'], r['오른쪽잘림px'], flush=True)
                except Exception as e:
                    bad.append(f'{pid}-{st}-{cut}'); print('실패', pid, st, cut, repr(e)[:200], flush=True)
    if os.path.exists(O + '자료.json'):
        d = json.load(open(O + '자료.json', encoding='utf-8')); d['STATS'].update(stats); d['CLOTH_STATS'].update(cstats); stats, cstats = d['STATS'], d['CLOTH_STATS']
    json.dump(dict(STATS=stats, CLOTH_STATS=cstats), open(O + '자료.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    if os.path.exists(O + '측정.json'):
        om = json.load(open(O + '측정.json', encoding='utf-8')); keep = {r['id'] for r in rows}; rows = [r for r in om if r['id'] not in keep] + rows
    json.dump(rows, open(O + '측정.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # 신발 지도 고침(fix_cloth.py, 처음판과 같은 처리). 그 스크립트는 폴더가 박혀 있어 폴더만 바꿔 돌린다
    if done:
        src = open(R + '달리기2컷/fix_cloth.py', encoding='utf-8').read().replace("O = 'art/전신/달리기2컷/앱용/'", f"O = '{O}'")
        src = src.replace("open('art/전신/달리기2컷/지도점검/고침-전후.json'", f"open('{O}고침-전후.json'")
        tmp = O + '_fix_cloth.py'; open(tmp, 'w', encoding='utf-8').write(src)
        r = subprocess.run([sys.executable, tmp] + done, capture_output=True, text=True, encoding='utf-8', errors='replace', env=dict(os.environ, PYTHONUTF8='1'))
        os.remove(tmp)
        print('신발 지도 고침', '끝' if r.returncode == 0 else '오류 ' + r.stderr[-300:])
    print('합성', len(done), '실패', len(bad), bad[:10])


if __name__ == '__main__':
    main()
