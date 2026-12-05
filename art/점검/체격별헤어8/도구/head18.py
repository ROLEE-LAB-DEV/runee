# -*- coding: utf-8 -*-
"""새 18명 머리 소품 3종 (2026-12-05, 좌표 방식, 새 그림 없음). 프로젝트 맨 위에서:
python -I art/점검/체격별헤어8/도구/head18.py check [인물 ...]        자동 검사만(뜸·삐짐·눈 가림·틀 밖)
python -I art/점검/체격별헤어8/도구/head18.py sheet <출력.jpg> [인물 ...]  인물마다 3종 × 1·3·5단계 서기·달리기 모음(기본 옷 위)
python -I art/점검/체격별헤어8/도구/head18.py app [인물 ...]          앱에 넣기: app/assets/character/headwear/<id>-<소품>.webp
 - acc.py place_one(기준 층을 머리 좌표로 늘려 얹기)을 그대로 쓴다. 좌표는 head_coords.py로 18명 180개를 새로 쟀다.
 - 앱 저장은 copy-coordi-art.py와 같은 압축(q80·알파60). 중간 파일(공장/소품/<키>/앱용)은 만들지 않는다(디스크 아끼기)."""
import sys, os, io, json
import numpy as np
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
import acc as A

KEYS = ['beanie-ivory', 'cap-black', 'cap-cream']
PEOPLE = ['round-side-part', 'slim-side-part', 'round-half-bun', 'round-dandy', 'round-as-perm', 'round-two-block', 'slim-half-bun', 'slim-dandy', 'slim-as-perm', 'slim-two-block',
          'f-round-top-bun', 'f-round-braid', 'f-round-hippie-perm', 'f-round-pixie', 'f-slim-top-bun', 'f-slim-braid', 'f-slim-hippie-perm', 'f-slim-pixie']
HW = 'app/assets/character/headwear/'
W = 'app/assets/character/whole/'
C = json.load(open(A.F + '머리좌표.json'))
ids_of = lambda p, stages=range(1, 6): [f'{p}-{s}-{q}' for s in stages for q in ('stand', 'run')]


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    cmd = sys.argv[1]
    if cmd == 'check':
        people = sys.argv[2:] or PEOPLE; out = {}
        for key in KEYS:
            bad = {}
            for p in people:
                for i in ids_of(p):
                    r = A.check_one(key, i, C); out[f'{i}|{key}'] = r
                    j = A.judge(r)
                    if j: bad[i] = (j, r)
            print(key, '검사', len(people) * 10, '의심', len(bad))
            for i, (j, r) in bad.items(): print('  ', i, j, r)
        json.dump(out, open('art/점검/체격별헤어8/소품-자동검사.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        return
    if cmd == 'sheet':
        dst = sys.argv[2]; people = sys.argv[3:] or PEOPLE
        rows = []
        for p in people:
            tiles = []
            for key in KEYS:
                for s in (1, 3, 5):
                    for q in ('stand', 'run'):
                        i = f'{p}-{s}-{q}'; b = Image.open(f'{W}{i}.webp').convert('RGBA'); b.alpha_composite(A.place_one(key, i, C))
                        c = C[i]; y0 = max(0, int(c['top'] - 40)); h = int(c['face_w'] * 3.2)
                        bg = Image.new('RGBA', b.size, (214, 218, 224, 255)); bg.alpha_composite(b)
                        cx = c['cx']; x0 = max(0, int(cx - 1.6 * c['face_w']))
                        t = bg.crop((x0, y0, x0 + int(3.2 * c['face_w']), y0 + h)).convert('RGB').resize((150, 150), Image.LANCZOS)
                        tiles.append(t)
            row = Image.new('RGB', (150 * len(tiles), 150), 'white')
            for k, t in enumerate(tiles): row.paste(t, (k * 150, 0))
            rows.append(row)
        sh = Image.new('RGB', (rows[0].width, 150 * len(rows)), 'white')
        for k, r in enumerate(rows): sh.paste(r, (0, k * 150))
        sh.save(dst, quality=84); print('모음', dst, sh.size); return
    if cmd == 'app':
        people = sys.argv[2:] or PEOPLE; n = tot = 0
        for p in people:
            for i in ids_of(p):
                for key in KEYS:
                    b = io.BytesIO(); A.place_one(key, i, C).save(b, 'WEBP', quality=80, alpha_quality=60, method=6)
                    dst = f'{HW}{i}-{key}.webp'; open(dst + '.tmp', 'wb').write(b.getvalue()); os.replace(dst + '.tmp', dst)
                    n += 1; tot += len(b.getvalue())
        print('앱에 넣음', n, f'{tot / 1e6:.2f}MB'); return


if __name__ == '__main__':
    main()
