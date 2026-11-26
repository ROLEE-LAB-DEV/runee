# -*- coding: utf-8 -*-
# 출시 새 옷 3벌(겨울 아이보리·차콜 세이지·올블랙)과 머리 소품 3개(비니·캡 둘)의 그림을 앱으로 복사한다 (2026-11-26 개발 방).
# 그림 방이 art/전신/ 아래 그림을 고친 뒤에는 이 스크립트만 다시 돌리면 된다(앱 코드는 고칠 것이 없다).
#
#   python mobile/scripts/copy-coordi-art.py                 # 세 벌 + 소품 셋 모두
#   python mobile/scripts/copy-coordi-art.py winter-ivory    # 한 벌만(소품은 그대로)
#   python mobile/scripts/copy-coordi-art.py --heads         # 소품만
#   python mobile/scripts/copy-coordi-art.py --icons          # 상점·옷장 아이콘만(전체 실행 때도 끝에 만든다)
#   python mobile/scripts/copy-coordi-art.py --drop-small-old  # 이미 앱에 있던 세 벌(재킷·레이스·하프집)의 작은 그림(-s)을 앱에서 뺀다(git에 남아 있음)
#
# 용량 줄이기 = design/A9 5장의 "안 B + 작은 그림 빼기":
#   본그림 webp q80 + 알파 60, 작은 그림(-s)은 싣지 않는다(앱이 본그림을 줄여 쓴다, character/jacket.js KITS.noSmall),
#   지도(mask·cloth·zone)는 4비트 무손실(0과 255는 그대로), 안경 조각은 그대로 복사, 자료 파일 whole-<키>.js는 그대로 복사.
# 원본(art/)은 읽기만 한다. 실행은 프로젝트 맨 위 폴더에서.
import sys, os, io, glob, shutil, json
import numpy as np
from PIL import Image
from multiprocessing import Pool

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
KITS = {'winter-ivory': '겨울아이보리', 'charcoal-sage': '차콜세이지', 'all-black': '올블랙'}
# 옷마다 읽는 폴더(art/전신/<옷>/<여기>). 그림 방이 최종본을 다른 폴더에 두면 이 줄만 바꾼다(예: 올블랙 '앱용-최종')
APP_FOLDER = {'winter-ivory': '앱용-최종', 'charcoal-sage': '앱용-최종', 'all-black': '앱용-최종'}   # 2026-11-26 그림 방 최종본
# 아이콘 신발 칠하기용 코디 색(app/character/coordi.js와 같게): (갑피, 밑창 또는 None)
COORDI_SHOES = {'winter-ivory': ('#3f4768', None), 'charcoal-sage': ('#535156', '#749066'), 'all-black': ('#323034', None)}
HEADS = ['beanie-ivory', 'cap-black', 'cap-cream']
WHOLE = os.path.join(ROOT, 'app', 'assets', 'character', 'whole')
HEAD_DIR = os.path.join(ROOT, 'app', 'assets', 'character', 'headwear')
CHAR = os.path.join(ROOT, 'app', 'character')


def q4(arr):
    q = (((arr.astype(int) >> 4) << 4) + 8).clip(0, 255)
    return np.where(arr == 0, 0, np.where(arr == 255, 255, q)).astype(np.uint8)


def work(job):
    src, out = job
    name = os.path.basename(src)
    if name.endswith('-glasses.webp'):
        shutil.copy(src, out)
        return os.path.getsize(src), os.path.getsize(out)
    im = Image.open(src)
    b = io.BytesIO()
    if name.endswith(('-mask.webp', '-cloth.webp', '-zone.webp')):
        Image.fromarray(q4(np.asarray(im.convert('RGB'))), 'RGB').save(b, 'WEBP', lossless=True, method=6)
    else:
        im.convert('RGBA').save(b, 'WEBP', quality=80, alpha_quality=60, method=6)
    with open(out + '.tmp', 'wb') as f: f.write(b.getvalue())
    os.replace(out + '.tmp', out)
    return os.path.getsize(src), os.path.getsize(out)


def kit_jobs(key):
    src = os.path.join(ROOT, 'art', '전신', KITS[key], APP_FOLDER[key])
    files = [f for f in glob.glob(os.path.join(src, f'*-{key}*.webp')) if not f.endswith(f'-{key}-s.webp')]
    shutil.copy(os.path.join(src, f'whole-{key}.js'), os.path.join(CHAR, f'whole-{key}.js'))
    # 예전에 복사한 작은 그림이 남아 있으면 지운다(앱은 본그림을 줄여 쓴다)
    for old in glob.glob(os.path.join(WHOLE, f'*-{key}-s.webp')): os.remove(old)
    return [(f, os.path.join(WHOLE, os.path.basename(f))) for f in files]


def head_jobs(key):
    src = os.path.join(ROOT, 'art', '전신', '공장', '소품', key, '앱용')
    os.makedirs(HEAD_DIR, exist_ok=True)
    return [(f, os.path.join(HEAD_DIR, os.path.basename(f))) for f in glob.glob(os.path.join(src, f'*-{key}.webp'))]


ITEMS = os.path.join(ROOT, 'app', 'assets', 'items')
ICON_PERSON = 'w-3-stand'   # 아이콘에 쓰는 대표 러너(여성형 3단계 서기). 기존 옷 아이콘(item-halfzip 등)처럼 전신 한 명
SET_HEAD = {'winter-ivory': 'beanie-ivory', 'all-black': 'cap-black'}


def fit_icon(im, size=384, top=23, bottom=361):
    """투명 바탕 정사각 384에 내용 높이 338로 가운데 맞춤(기존 상점 아이콘과 같은 자리). 작은 것(-s)은 192"""
    im = im.crop(im.getbbox())
    h = bottom - top; w = max(1, round(im.width * h / im.height))
    if w > size - 46: w = size - 46; h = max(1, round(im.height * w / im.width))
    im = im.resize((w, h), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(im, ((size - w) // 2, top + (bottom - top - h) // 2), im)
    return out


def save_icon(im, name):
    os.makedirs(ITEMS, exist_ok=True)
    im.save(os.path.join(ITEMS, name + '.webp'), 'WEBP', quality=85, alpha_quality=80, method=6)
    im.resize((192, 192), Image.LANCZOS).save(os.path.join(ITEMS, name + '-s.webp'), 'WEBP', quality=85, alpha_quality=80, method=6)


def _hex(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def paint_shoes(stem, upper, sole):
    base = Image.open(stem + '.webp')
    pic = np.asarray(base.convert('RGBA')).astype(float)
    cb = np.asarray(Image.open(stem + '-cloth.webp').convert('RGB').resize(base.size))[..., 2].astype(float) / 255
    zb = np.asarray(Image.open(stem + '-zone.webp').convert('RGB').resize(base.size))[..., 2].astype(float) / 255
    rgb = pic[..., :3]; lum = rgb.mean(axis=2)
    for w, hexc in ((cb * (1 - zb), upper), (cb * zb, sole)):
        if not hexc or (w > 0.5).sum() == 0: continue
        ref = lum[w > 0.5].mean()
        painted = np.clip(_hex(hexc)[None, None, :] * (0.6 + 0.4 * lum / max(ref, 1))[..., None], 0, 255)
        rgb = rgb * (1 - w[..., None]) + painted * w[..., None]
    return Image.fromarray(np.dstack([rgb, pic[..., 3]]).astype(np.uint8), 'RGBA')


def icons():
    """상점·옷장 아이콘: 옷은 대표 러너 전신(세트는 머리 소품까지), 머리 소품은 대표 러너 머리 둘레를 잘라 정사각으로"""
    for key in KITS:
        # 앱에 복사된 그림에서 만든다(앱 화면과 같은 판). 신발은 코디 색으로 칠한다(갑피 = cloth B × (1 − zone B), 밑창 = cloth B × zone B)
        im = paint_shoes(os.path.join(WHOLE, f'{ICON_PERSON}-{key}'), *COORDI_SHOES[key])
        head = SET_HEAD.get(key)
        if head:
            ov = Image.open(os.path.join(ROOT, 'art', '전신', '공장', '소품', head, '앱용', f'{ICON_PERSON}-{head}.webp')).convert('RGBA').resize(im.size)
            im = Image.alpha_composite(im, ov)
        save_icon(fit_icon(im), f'item-{key}')
    base = Image.open(os.path.join(WHOLE, f'{ICON_PERSON}.webp')).convert('RGBA')
    for key in HEADS:
        ov = Image.open(os.path.join(ROOT, 'art', '전신', '공장', '소품', key, '앱용', f'{ICON_PERSON}-{key}.webp')).convert('RGBA').resize(base.size)
        im = Image.alpha_composite(base, ov)
        x0, y0, x1, y1 = ov.getbbox()
        side = int(max(x1 - x0, y1 - y0) * 1.5); cx, cy = (x0 + x1) // 2, (y0 + y1) // 2 + int((y1 - y0) * 0.25)
        crop = im.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2))
        sq = crop.resize((338, 338), Image.LANCZOS)
        out = Image.new('RGBA', (384, 384), (0, 0, 0, 0)); out.paste(sq, (23, 23), sq)
        save_icon(out, f'head-{key}')
    # 양말 색: 발 둘레를 잘라 칠해 보니 지도가 신발 목까지 걸쳐 어색했다 → 색 견본 원(옅은 그늘·테두리)으로 둔다. 그림 방이 양말 아이콘을 만들면 그것으로 바꾼다
    yy, xx = np.mgrid[0:384, 0:384]
    d = np.sqrt((xx - 192) ** 2 + (yy - 192) ** 2)
    alpha = np.clip((150 - d) * 2, 0, 255)
    shade = 1.08 - 0.22 * np.clip((yy - 60) / 260, 0, 1) - 0.08 * np.clip((xx - 60) / 260, 0, 1)
    ring = np.clip(1 - np.abs(d - 146) / 4, 0, 1)
    for key, hexc in SOCKS.items():
        target = np.array([int(hexc[i:i + 2], 16) for i in (1, 3, 5)], float)
        rgb = np.clip(target[None, None, :] * shade[..., None], 0, 255) * (1 - 0.35 * ring[..., None]) + 255 * 0.35 * ring[..., None]
        save_icon(Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), 'RGBA'), key)
    print('아이콘:', [f'item-{k}' for k in KITS] + [f'head-{k}' for k in HEADS] + list(SOCKS))


SOCKS = {'socks-navy': '#2b3463', 'socks-charcoal': '#4c4a4c', 'socks-sage': '#7d9870'}   # app/core/catalog.js 양말 색과 같게


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--icons' in args:
        icons(); sys.exit(0)
    if '--drop-small-old' in args:
        n = 0
        for kit in ['jacket', 'race', 'halfzip']:
            for f in glob.glob(os.path.join(WHOLE, f'*-{kit}-s.webp')): os.remove(f); n += 1
        print('옛 세 벌 작은 그림 뺌:', n, '장')
        sys.exit(0)
    kits = [a for a in args if a in KITS] or ([] if '--heads' in args else list(KITS))
    heads = HEADS if ('--heads' in args or not [a for a in args if a in KITS]) else []
    report = {}
    with Pool(3) as pool:
        for key in kits:
            rs = pool.map(work, kit_jobs(key), chunksize=16)
            report[key] = {'장': len(rs), '원본MB': round(sum(r[0] for r in rs) / 1e6, 1), '앱MB': round(sum(r[1] for r in rs) / 1e6, 1)}
            print(key, report[key])
        for key in heads:
            rs = pool.map(work, head_jobs(key), chunksize=16)
            report[key] = {'장': len(rs), '원본MB': round(sum(r[0] for r in rs) / 1e6, 1), '앱MB': round(sum(r[1] for r in rs) / 1e6, 1)}
            print(key, report[key])
    print(json.dumps(report, ensure_ascii=False))
    icons()
