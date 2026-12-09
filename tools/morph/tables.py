"""앱의 숫자 표(app/character/whole-*.js)를 L1~L9 이름으로 이어 계산한다(개발 방이 가져다 쓰는 자료).

선행: node tools/morph/dump-tables.mjs → art/몸9단계/data/source-tables.json,  build.py·assemble.py → rows/·out/
실행: python tools/morph/tables.py  → art/몸9단계/data/tables-L.json  (표 이름 → { '<인물>-L<n>-<자세>': 값 })
방법:
  - 색 표(STATS, *_CLOTH_STATS): 쓴 기준 두 단계의 값을 t로 섞는다(t=0이면 기준 값 그대로).
  - 자리 표(GLASSES·CUT_GLASSES·*_GLASSES, BIB·CUT_BIB·*_BIB): 그림이 가운데 맞춤 틀이라 x를 '가장 넓은 틀' 기준으로 바꿔 섞고,
    새 그림 너비에 맞춰 다시 x를 바꾼다. 안경은 [x,y,w,h], 번호표는 [x,y,크기].
  - FOOT·CUT_HEAD는 같은 식으로 값만 섞는다(근사. 달리기 컷 발·모자 옮김이라 개발 방이 눈으로 확인한다).
  - 안경 덧그림(-glasses.webp) 그림 자체는 가까운 기준의 것을 복사해 뒀다(glasses-sprites.json).
"""
import os, sys, json, glob, re
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
import morphlib as M

KIT_OF_PREFIX = {'ALL_BLACK': '-all-black', 'CHARCOAL_SAGE': '-charcoal-sage', 'HALFZIP': '-halfzip', 'JACKET': '-jacket', 'RACE': '-race', 'WINTER_IVORY': '-winter-ivory'}
POSITION = ('GLASSES', 'BIB')                # 이름이 이걸로 끝나면 자리 표
PLAIN_LERP = ('FOOT', 'CUT_HEAD')


def lerp(x, y, t):
    if isinstance(x, list):
        return [lerp(p, q, t) for p, q in zip(x, y)]
    return round(x * (1 - t) + y * t, 2)


def width_of(path):
    return Image.open(path).size[0]


def main():
    src = json.load(open(os.path.join(M.OUT, 'data', 'source-tables.json'), encoding='utf-8'))
    rows = {}
    for fp in glob.glob(os.path.join(M.OUT, 'rows', '*.json')):
        for r in json.load(open(fp, encoding='utf-8'))['rows']:
            rows[(r['person'], r['pose'], '' if r['kit'] == 'default' else r['kit'], r['L'])] = r
    wcache = {}

    def group_widths(person, pose, kit):
        k = (person, pose, kit)
        if k not in wcache:
            ws = []
            for s in range(1, 6):
                ws.append(width_of(os.path.join(M.WHOLE, M.fname(person, s, pose, kit))))
            wcache[k] = ws
        return wcache[k]

    result, skipped = {}, []
    for tname, table in src.items():
        mod, name = tname.split('.')
        kit = ''
        for pre, kk in KIT_OF_PREFIX.items():
            if name.startswith(pre + '_'):
                kit = kk
        base = name[len(next((p for p in KIT_OF_PREFIX if name.startswith(p + '_')), '')) + 1:] if kit else name
        if not table:
            skipped.append(tname)
            continue
        is_pos = base.endswith(POSITION) or base in ('CUT_BIB', 'CUT_GLASSES')
        out = {}
        pairs = set()
        for key in table:
            m = re.match(r'^(.+)-([1-5])-(stand|run|run-mid|run2)$', key)
            if m:
                pairs.add((m.group(1), m.group(3)))
        for person, pose in sorted(pairs):
            for L in range(1, 10):
                r = rows.get((person, pose, kit, L))
                if not r:
                    continue
                a, b, t = r['used_a'], r['used_b'], r['t_used']
                ka, kb = f'{person}-{a}-{pose}', f'{person}-{b}-{pose}'
                if ka not in table and kb not in table:
                    continue
                if ka not in table or kb not in table:
                    # 옷 전용 안경처럼 일부 단계에만 값이 있는 표: 가까운 기준(안경 그림을 복사한 쪽)에 값이 있을 때만 쓴다
                    near, nk = (a, ka) if t < 0.5 else (b, kb)
                    if nk not in table:
                        continue
                    va = vb = table[nk]
                    a = b = near
                else:
                    va, vb = table[ka], table[kb]
                if a == b or t == 0.0:
                    if is_pos and a == b and (a != r['used_a'] or r['used_a'] != r['used_b']):
                        ws = group_widths(person, pose, kit)
                        Wp = max(ws)
                        wout = width_of(os.path.join(M.OUT, 'out', 'whole', M.fname(person, f'L{L}', pose, kit)))
                        v = list(va)
                        v[0] = round(v[0] + (Wp - ws[a - 1]) // 2 - (Wp - wout) // 2, 2)
                        out[f'{person}-L{L}-{pose}'] = v
                        continue
                    v = va
                elif is_pos:
                    ws = group_widths(person, pose, kit)
                    Wp = max(ws)
                    wout = width_of(os.path.join(M.OUT, 'out', 'whole', M.fname(person, f'L{L}', pose, kit)))
                    va2, vb2 = list(va), list(vb)
                    va2[0] += (Wp - ws[a - 1]) // 2
                    vb2[0] += (Wp - ws[b - 1]) // 2
                    v = lerp(va2, vb2, t)
                    v[0] = round(v[0] - (Wp - wout) // 2, 2)
                else:
                    v = lerp(va, vb, t)
                out[f'{person}-L{L}-{pose}'] = v
        result[tname] = out
        print(tname, len(out), flush=True)
    # 근사로만 섞은 표 표시
    meta = {'_설명': '표 이름은 app/character 모듈.내보낸이름. 키는 <인물>-L<n>-<자세>. 값은 쓴 기준 두 단계(levels.json의 used)의 섞음.',
            '_자리표': [k for k in result if k.split('.')[1].endswith(POSITION) or k.split('.')[1] in ('CUT_BIB', 'CUT_GLASSES')],
            '_근사': [k for k in result if k.split('.')[1] in PLAIN_LERP], '_빈표': skipped}
    json.dump({**meta, 'tables': result}, open(os.path.join(M.OUT, 'data', 'tables-L.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('wrote tables-L.json')


if __name__ == '__main__':
    main()
