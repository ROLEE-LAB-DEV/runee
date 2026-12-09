"""run2 다시 만들기 마무리 (2026-12-10):
  1) _run2-new/rows(새 선택)와 rows/<사람>.json(지난 계산)을 합쳐 art/몸9단계/run2-다시.csv
  2) --install : _run2-new/whole/ 의 파일을 out/whole/ 로 복사(같은 이름이면 덮어씀)
  3) 숫자 표: run2 칸의 색·번호표·안경·FOOT·CUT_HEAD 값을 새 (a,b,t)로 다시 이어 계산 → data/tables-L-run2.json
     (바뀐 칸만 담은 changed, 전체 run2 칸 all). 지난 tables-L.json과 안 바뀐 칸이 같은지 확인한다.
"""
import os, sys, json, glob, re, csv, shutil
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
import morphlib as M
import run2fix as R
NEW = os.path.join(M.OUT, '_run2-new')
ORIG = R.ORIG
OUTW = os.path.join(M.OUT, 'out', 'whole')

def old_rows():
    """지난 계산(검사.csv: 이 방이 건드리지 않는 원자료)에서 run2 기본 옷 행을 읽는다."""
    d = {}
    for r in csv.DictReader(open(os.path.join(M.OUT, '검사.csv'), encoding='utf-8-sig')):
        if r['pose'] == 'run2' and r['kit'] == 'default':
            r['L'] = int(r['L']); r['used_a'] = int(r['used_a']); r['used_b'] = int(r['used_b']); r['t_used'] = float(r['t_used'])
            d[(r['person'], r['L'])] = r
    return d

def new_rows():
    d = {}
    for fp in glob.glob(os.path.join(NEW, 'rows', '*.json')):
        for r in json.load(open(fp, encoding='utf-8')):
            d[(r['person'], r['L'])] = r
    return d

def final_used():
    """(사람, L) → (used_a, used_b, t_used, 바뀜 여부)"""
    o, n = old_rows(), new_rows()
    out = {}
    for k, r in o.items():
        nr = n.get(k)
        if nr and nr['status'] == '바꿈':
            out[k] = (nr['used_a'], nr['used_b'], nr['t_used'], True)
        else:
            out[k] = (r['used_a'], r['used_b'], r['t_used'], False)
    return out, o, n

def write_csv():
    R._load()
    fu, o, n = final_used()
    cols = ['person', 'L', '상태', '방법', '계획a', '계획b', '계획t', '지난a', '지난b', '지난t', '지난처리', '새a', '새b', '새t', '면적차이_pct', '잔상지수', '검사걸림', '남은대체']
    rows = []
    for (p, L), r in sorted(o.items()):
        if L in (1, 9):
            continue
        cells, au = R.plan_cells(p)
        c = cells[L - 1]
        a, b, t, changed = fu[(p, L)]
        T = R.target_area(au, c['a'], c['b'], c['t'])
        sc = au[a - 1] * (1 - t) + au[b - 1] * t
        dev = abs(sc - T) / au[0] * 100
        nr = n.get((p, L), {})
        single = (t == 0.0 or a == b) and c['t'] != 0.0 and not (c['a'] == c['b'])
        rows.append({'person': p, 'L': L, '상태': '바꿈' if changed else '그대로', '방법': nr.get('method', 'keep') if changed else 'keep',
                     '계획a': c['a'], '계획b': c['b'], '계획t': c['t'], '지난a': r['used_a'], '지난b': r['used_b'], '지난t': r['t_used'],
                     '지난처리': r['action'], '새a': a, '새b': b, '새t': t, '면적차이_pct': round(dev, 2),
                     '잔상지수': nr.get('ghost', round(R.excess(p, c['a'], c['b']) * 4 * t * (1 - t), 2)) if changed else '',
                     '검사걸림': nr.get('judge', ''), '남은대체': '예' if single else ''})
    with open(os.path.join(M.OUT, 'run2-다시.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)
    ch = sum(1 for r in rows if r['상태'] == '바꿈'); sg = sum(1 for r in rows if r['남은대체'])
    print('csv', len(rows), '행, 바꿈', ch, ', 한 장 그대로 쓰는 칸', sg, ', 면적차이 최대', max(r['면적차이_pct'] for r in rows))
    return rows

def install():
    names = os.listdir(os.path.join(NEW, 'whole'))
    for nm in names:
        shutil.copyfile(os.path.join(NEW, 'whole', nm), os.path.join(OUTW, nm))
    print('복사', len(names))

# ---- 숫자 표
KEY = re.compile(r'^(.+)-([1-5])-(run2)$')
POSITION = ('GLASSES', 'BIB')

def lerp(x, y, t):
    if isinstance(x, list):
        return [lerp(p, q, t) for p, q in zip(x, y)]
    return round(x * (1 - t) + y * t, 2)

def width_of(p):
    return Image.open(p).size[0]

def tables(fu):
    src = json.load(open(os.path.join(M.OUT, 'data', 'source-tables.json'), encoding='utf-8'))
    ws = {}
    def widths(person):
        if person not in ws:
            ws[person] = [width_of(os.path.join(ORIG, M.fname(person, s, 'run2'))) for s in range(1, 6)]
        return ws[person]
    result = {}
    for tname, table in src.items():
        mod, name = tname.split('.')
        if any(name.startswith(pre + '_') for pre in ('ALL_BLACK', 'CHARCOAL_SAGE', 'HALFZIP', 'JACKET', 'RACE', 'WINTER_IVORY')):
            continue   # 옷 전용 표에는 run2가 없다
        people = sorted({m.group(1) for k in table for m in [KEY.match(k)] if m})
        if not people:
            continue
        is_pos = name.endswith(POSITION) or name in ('CUT_BIB', 'CUT_GLASSES')
        out = {}
        for p in people:
            for L in range(1, 10):
                a, b, t, _ = fu[(p, L)] if (p, L) in fu else (None,) * 4
                if a is None:
                    continue
                ka, kb = f'{p}-{a}-run2', f'{p}-{b}-run2'
                if ka not in table and kb not in table:
                    continue
                if ka not in table or kb not in table:
                    near, nk = (a, ka) if t < 0.5 else (b, kb)
                    if nk not in table:
                        continue
                    va = vb = table[nk]; a = b = near
                else:
                    va, vb = table[ka], table[kb]
                oa, ob = fu[(p, L)][0], fu[(p, L)][1]
                if a == b or t == 0.0:
                    if is_pos and a == b and (a != oa or oa != ob):
                        w_ = widths(p); Wp = max(w_)
                        wout = width_of(os.path.join(OUTW, M.fname(p, f'L{L}', 'run2')))
                        v = list(va); v[0] = round(v[0] + (Wp - w_[a - 1]) // 2 - (Wp - wout) // 2, 2)
                        out[f'{p}-L{L}-run2'] = v
                        continue
                    v = va
                elif is_pos:
                    w_ = widths(p); Wp = max(w_)
                    wout = width_of(os.path.join(OUTW, M.fname(p, f'L{L}', 'run2')))
                    va2, vb2 = list(va), list(vb)
                    va2[0] += (Wp - w_[a - 1]) // 2; vb2[0] += (Wp - w_[b - 1]) // 2
                    v = lerp(va2, vb2, t); v[0] = round(v[0] - (Wp - wout) // 2, 2)
                else:
                    v = lerp(va, vb, t)
                out[f'{p}-L{L}-run2'] = v
        result[tname] = out
    return result

def write_tables():
    fu, o, n = final_used()
    res = tables(fu)
    old = json.load(open(os.path.join(M.OUT, 'data', 'tables-L.json'), encoding='utf-8'))['tables']
    changed, same_ok, bad = {}, 0, []
    for tname, d in res.items():
        for k, v in d.items():
            p, L = re.match(r'^(.+)-L(\d)-run2$', k).groups()
            was_changed = fu[(p, int(L))][3]
            ov = old.get(tname, {}).get(k)
            if was_changed:
                changed.setdefault(tname, {})[k] = v
            else:
                if ov == v: same_ok += 1
                else: bad.append((tname, k, ov, v))
    json.dump({'_설명': 'run2 칸(L2~L8)을 새로 계산한 표 값. changed는 바뀐 칸만(앱 표에서 같은 키를 이 값으로 바꾼다), all은 모든 run2 칸.',
               'changed': changed, 'all': res}, open(os.path.join(M.OUT, 'data', 'tables-L-run2.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    nch = sum(len(v) for v in changed.values())
    print('표 바뀐 값', nch, '(표 수', len(changed), '), 안 바뀐 칸 일치', same_ok, '불일치', len(bad), bad[:3])

def update_rows():
    """rows/<사람>.json의 run2 기본 옷 행을 새 선택으로 맞춘다(첫 검사에서 걸린 이유 first_flags는 검사.csv에서 되살린다)."""
    fu, o, n = final_used()
    cnt = 0
    for fp in glob.glob(os.path.join(M.OUT, 'rows', '*.json')):
        d = json.load(open(fp, encoding='utf-8'))
        for r in d['rows']:
            if r['pose'] == 'run2' and r['kit'] == 'default':
                k = (r['person'], r['L'])
                if k not in o:
                    continue
                r['first_flags'] = o[k]['first_flags']
                if fu[k][3]:
                    a, b, t, _ = fu[k]
                    r['used_a'], r['used_b'], r['t_used'] = a, b, t
                    r['action'] = 'run2다시:' + n[k]['method']
                    cnt += 1
                else:
                    r['used_a'], r['used_b'], r['t_used'], r['action'] = o[k]['used_a'], o[k]['used_b'], o[k]['t_used'], o[k]['action']
        json.dump(d, open(fp, 'w', encoding='utf-8'), ensure_ascii=False)
    print('rows 갱신', cnt)


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--rows' in args:
        update_rows()
    if '--install' in args:
        install()
    write_csv()
    if '--tables' in args:
        write_tables()
