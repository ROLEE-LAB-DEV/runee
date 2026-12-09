"""사이 단계 run2 다시 만들기 (2026-12-10).

문제: 원본 run2는 단계마다 팔 자세가 다른 그림이 섞여 있어(run2-자세묶음.json) 자세가 다른 두 그림을 흐름으로 이으면 팔이 두 겹으로 보인다.
방법(칸마다 고른다):
  keep    : 계획의 두 기준(a,b)이 같은 자세 묶음이면 지금 그림 그대로(재생성 안 함).
  classmorph : 다른 자세 묶음이면, 같은 묶음 안에서 목표 몸 면적(계획 면적)을 감싸는 두 기준을 골라 그 사이를 섞는다.
  snap    : 감싸는 쌍이 없으면 계획의 두 기준 중 가까운 쪽 그림을 그대로 쓴다.
  (시험용) allsnap: 다른 자세 묶음 칸을 전부 snap.
원본 1~5단계 run2는 git에서 art/몸9단계/_orig-run2/에 꺼내 둔다(앱 쪽은 이미 L 이름으로 바뀌었다).
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
import morphlib as M
import build as B
ORIG = os.path.join(M.OUT, '_orig-run2', 'app', 'assets', 'character', 'whole')
B.M.WHOLE = ORIG          # build.Group이 원본 1~5단계를 읽게 한다
M.WHOLE = ORIG
EXTRAP = 0.3              # 감싸는 쌍이 없을 때 이만큼(쌍 간격 대비)까지는 바깥으로 이어 늘린다

LV = None
CL = None
def _load():
    global LV, CL
    if LV is None:
        LV = json.load(open(os.path.join(M.OUT, 'levels.json'), encoding='utf-8'))['persons']
        CL = json.load(open(os.path.join(M.OUT, 'run2-자세묶음.json'), encoding='utf-8'))

def class_of(person):
    _load()
    return CL[person]['classes']

def same_class(person, a, b):
    return a == b or any(a in c and b in c for c in class_of(person))

def plan_cells(person):
    _load()
    pl = LV[person]['plans']['run']
    return pl['levels'], pl['area_used']

def target_area(area_used, a, b, t):
    return area_used[a - 1] * (1 - t) + area_used[b - 1] * t

DIAG = os.path.join(M.OUT, 'run2-진단')
KEEP_TH = 4.5     # 초과분이 이보다 작으면 같은 자세(그대로 섞어도 팔이 두 겹이 되지 않음)
G_W, SPAN_W, PLAN_W = 0.25, 0.4, 0.3
_ex = {}
def excess(person, r1, r2):
    if r1 == r2:
        return 0.0
    if person not in _ex:
        _ex[person] = json.load(open(os.path.join(DIAG, person + '.json'), encoding='utf-8'))
    a, b = sorted((r1, r2))
    return max(0.0, _ex[person][f'{a}-{b}']['excess'])

# 눈으로 보고 손으로 고른 칸: 자동 선택이 몸통·반바지 윤곽이 겹쳐 보이는 그림을 골랐을 때 같은 자세 묶음의 다른 쌍으로 바꾼다.
OVERRIDES = {('round-two-block', 2): (1, 3, 0.62),      # 2-3 사이는 배·반바지 윤곽이 겹쳐 보임
             ('f-slim-long-straight', 8): (2, 2, 0.0)}   # 3-4 사이는 머리카락이 회색 잔상으로 겹침(머리 결이 단계마다 다름)


def choose(person, cell, area_used, ghost_max=4.5):
    """칸(L, a, b, t) → dict(method, a, b, t, dev, ghost). 면적은 계획의 세 컷 평균(area_used).
    후보 = 모든 기준 쌍(r1<r2) × t'(0.05 간격). 비용 = 면적 어긋남(시작 면적 대비 %) + 0.8×잔상지수 + 쌍 간격·계획 쌍과 다름 벌점.
    잔상지수 = 쌍의 자세 초과분 × 4t'(1-t') (가운데 섞일수록 큼). ghost_max를 넘는 후보는 버린다."""
    L, a, b, t = cell['L'], cell['a'], cell['b'], cell['t']
    if (person, L) in OVERRIDES:
        oa, ob, ot = OVERRIDES[(person, L)]
        T0 = target_area(area_used, a, b, t)
        dv = abs(area_used[oa - 1] * (1 - ot) + area_used[ob - 1] * ot - T0) / area_used[0] * 100
        return {'method': 'snap(눈고름)' if oa == ob else 'classmorph(눈고름)', 'a': oa, 'b': ob, 't': ot, 'dev': round(dv, 2), 'ghost': round(excess(person, oa, ob) * 4 * ot * (1 - ot), 2)}
    ex_ab = excess(person, a, b)
    if t == 0.0 or a == b or ex_ab < KEEP_TH:
        return {'method': 'keep', 'a': a, 'b': b, 't': t, 'dev': 0.0, 'ghost': round(ex_ab * 4 * t * (1 - t), 2)}
    T = target_area(area_used, a, b, t)
    start = area_used[0]
    best = None
    for r1 in range(1, 6):
        for r2 in range(r1 + 1, 6):
            ex = excess(person, r1, r2)
            for k in range(0, 21):
                tt = k / 20
                g = ex * 4 * tt * (1 - tt)
                if g > ghost_max:
                    continue
                sc = area_used[r1 - 1] * (1 - tt) + area_used[r2 - 1] * tt
                dev = abs(sc - T) / start * 100
                cost = dev + G_W * g + SPAN_W * (r2 - r1) + (0 if (r1, r2) == tuple(sorted((a, b))) else PLAN_W)
                if best is None or cost < best[0]:
                    best = (cost, r1, r2, tt, dev, g)
    _, r1, r2, tt, dev, g = best
    if tt <= 0.0:
        return {'method': 'snap', 'a': r1, 'b': r1, 't': 0.0, 'dev': round(dev, 2), 'ghost': 0.0}
    if tt >= 1.0:
        return {'method': 'snap', 'a': r2, 'b': r2, 't': 0.0, 'dev': round(dev, 2), 'ghost': 0.0}
    meth = 'planpair' if (r1, r2) == tuple(sorted((a, b))) else 'classmorph'
    return {'method': meth, 'a': r1, 'b': r2, 't': round(tt, 3), 'dev': round(dev, 2), 'ghost': round(g, 2)}


# ---------------------------------------------------------------- 만들기
import shutil
from concurrent.futures import ThreadPoolExecutor

def _old_action(person, L):
    d = json.load(open(os.path.join(M.OUT, 'rows', person + '.json'), encoding='utf-8'))['rows']
    for r in d:
        if r['pose'] == 'run2' and r['kit'] == 'default' and r['L'] == L:
            return r['action']
    return ''

PURE = ('계산', '기준그대로')


def mid_wide(g, a, b, t):
    """(a,b,t) 사이 그림. 가로는 두 기준 너비를 섞은 값이 기본이고, 팔이 가장자리에 닿으면 팔이 안 잘리게 가운데에서 필요한 만큼 넓힌다. (그림, 너비) 반환."""
    full = M.blend(g.pad[a - 1], g.pad[b - 1], g.flow(a, b), g.flow(b, a), t, True)
    w0 = g.width(a, b, t)
    cols = np.where((full[..., 3] > 0.1).any(0))[0]
    cx = g.W / 2.0
    half = max(cx - cols[0], cols[-1] + 1 - cx) + 4
    w = int(min(g.W, max(w0, 2 * np.ceil(half))))
    return M.crop_to(full, w), w


def edge_count(img):
    return float((img[:, :3, 3] > 0.1).sum() + (img[:, -3:, 3] > 0.1).sum())


def judge2(g, a, b, t, img):
    """build.judge와 같되, 원본 기준 그림 자체가 가장자리에 닿아 있는 사람은(몸이 틀 밖으로 잘린 원본) 기준보다 늘었을 때만 '가장자리잘림'으로 본다."""
    why, meas = g.judge(a, b, t, img)
    why = [w for w in why if w != '가장자리잘림']
    base = max(edge_count(g.main[a - 1]), edge_count(g.main[b - 1]))
    if edge_count(img) > base * 1.3 + 6:
        why.append('가장자리잘림')
    return why, meas


def part_wide(g, a, b, t, pt, w):
    return M.crop_to(M.blend(g.part_img(a, pt), g.part_img(b, pt), g.flow(a, b), g.flow(b, a), t, False), w)


def build_person(person, out_dir, pool, only_L=None, ghost_max=4.5):
    """한 사람의 run2 L2~L8 중 다시 만들 칸을 out_dir/whole/에 만들고 행 목록(모든 칸)을 돌려준다.
    다시 만들 칸 = 계획 두 기준이 다른 자세 묶음인 칸 + 지난번에 검사에 걸려 당김·대체했던 칸(가장자리 잘림은 이제 가로를 넓혀 푼다)."""
    cells, au = plan_cells(person)
    g = B.Group(person, 'run2', '')
    rows, futs = [], []
    for c in cells:
        L = c['L']
        if L in (1, 9):
            continue
        if only_L and L not in only_L:
            continue
        ch = choose(person, c, au, ghost_max)
        old_act = _old_action(person, L)
        redo = ch['method'] == 'keep' and old_act not in PURE and c['t'] != 0.0
        row = {'person': person, 'L': L, 'plan_a': c['a'], 'plan_b': c['b'], 'plan_t': c['t'], 'method': ch['method'],
               'used_a': ch['a'], 'used_b': ch['b'], 't_used': ch['t'], 'dev_pct': ch['dev'], 'ghost': ch['ghost'], 'judge': '', 'note': '', 'old_action': old_act}
        if ch['method'] == 'keep' and not redo:
            row['status'] = '그대로'
            rows.append(row)
            continue
        if redo:
            row['method'] = 'planpair(다시)'
        base = f'{person}-L{L}-run2'
        a, b, t = ch['a'], ch['b'], ch['t']
        img, wid = None, 0
        if ch['method'] != 'snap':
            img, wid = mid_wide(g, a, b, t)
            why, meas = judge2(g, a, b, t, img)
            if why:   # 걸리면 가까운 기준 쪽으로 당기고, 그래도 걸리면 가까운 기준 그림
                row['judge'] = '|'.join(why)
                ok = False
                for f in (0.6, 0.35):
                    tt = round(t * f, 3) if t <= 0.5 else round(1 - (1 - t) * f, 3)
                    img2, w2 = mid_wide(g, a, b, tt)
                    why2, _ = judge2(g, a, b, tt, img2)
                    if not why2:
                        ok, t, img, wid = True, tt, img2, w2
                        row['method'] += f'+당김x{f}'
                        break
                if not ok:
                    near = a if t < 0.5 else b
                    a = b = near; t = 0.0; img = None
                    row['method'] = 'snap(검사걸림)'
        if img is None:   # snap: 기준 그림 그대로 복사
            B.copy_src(person, a, 'run2', '', '', os.path.join(out_dir, 'whole', base + '.webp'))
            for pt in g.parts:
                B.copy_src(person, a, 'run2', '', pt, os.path.join(out_dir, 'whole', base + pt + '.webp'))
            full = g.main[a - 1]
            b = a
        else:
            futs.append(M.save_webp(img, os.path.join(out_dir, 'whole', base + '.webp'), 91, pool))
            for pt in g.parts:
                futs.append(M.save_webp(part_wide(g, a, b, t, pt, wid), os.path.join(out_dir, 'whole', base + pt + '.webp'), 95, pool))
            full = img
        sm = B.small_of(full)
        futs.append(pool.submit(M._write, sm, os.path.join(out_dir, 'whole', base + '-s.webp'), 90))
        near = a if (t < 0.5) else b
        far = b if near == a else a
        for st in (near, far):
            src = os.path.join(M.WHOLE, M.fname(person, st, 'run2', '', '-glasses'))
            if os.path.exists(src):
                shutil.copyfile(src, os.path.join(out_dir, 'whole', base + '-glasses.webp'))
                row['glasses_from'] = st
                break
        row['used_a'], row['used_b'], row['t_used'] = a, b, t
        row['status'] = '바꿈'
        row['area_own'] = round(M.body_area(M.pad_to(full, g.H, g.W)), 3)
        rows.append(row)
    for f in futs:
        f.result()
    del g
    return rows
