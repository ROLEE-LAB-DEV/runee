"""줄 세우기: 인물마다 stand 기본 그림의 몸 면적을 재서 기준 단계 사슬과 L1~L9의 (a, b, t)를 정해 art/몸9단계/levels.json에 쓴다.

실행: python tools/morph/measure.py            (32명 전부, 몇 초)
규칙:
 - 기준 사슬은 단계 1→5가 한 방향으로만 가게 고른다. 1과 5는 늘 남기고, 2~4는 역행·같은 단계(앞 기준과의 차가
   전체 변화 폭의 EPS 미만)를 뺀다.
 - L2~L8은 시작 대비 전체 변화 폭의 30·42·53·64·74·83·92%에 면적이 오도록 사슬 위 두 기준 사이 t를 정한다.
 - 같은 인물의 모든 자세·옷에 같은 (a,b,t)를 쓴다(L3이면 서 있든 달리든 같은 몸). 자세별 면적 순서는 그대로 적어 둔다.
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
import morphlib as M

EPS = 0.03   # 사슬에 남길 최소 간격(전체 변화 폭 대비)


def areas(person, pose, kit=''):
    out = []
    for s in range(1, 6):
        p = os.path.join(M.WHOLE, M.fname(person, s, pose, kit))
        out.append(M.body_area(M.load(p)))
    return out


def chain_of(v):
    """v[0..4]: 단계 1~5 면적. 기준 사슬(0 시작 인덱스)을 돌려준다."""
    sign = 1 if v[4] > v[0] else -1
    rng = abs(v[4] - v[0])
    keep = [0]
    for i in (1, 2, 3):
        if (v[i] - v[keep[-1]]) * sign >= EPS * rng and (v[4] - v[i]) * sign >= EPS * rng:
            keep.append(i)
    keep.append(4)
    return keep, sign


def plan(v):
    keep, sign = chain_of(v)
    levels = []
    for k, f in enumerate(M.FRACS):
        tv = v[0] + f * (v[4] - v[0])
        a = b = t = None
        for x, y in zip(keep, keep[1:]):
            if (tv - v[x]) * sign <= (v[y] - v[x]) * sign + 1e-9:
                a, b = x, y
                t = (tv - v[x]) / (v[y] - v[x])
                break
        if t <= M.SNAP:
            b, t = a, 0.0           # 기준 a 그대로
        elif t >= 1 - M.SNAP:
            a, t = b, 0.0           # 기준 b 그대로
        levels.append({'L': k + 1, 'a': a + 1, 'b': b + 1, 't': round(float(t), 3), 'target_pct': round(f * 100, 1)})
    return keep, sign, levels


def plan_entry(v):
    keep, sign, levels = plan(v)
    base = v[0]
    for lv in levels:
        lv['target_change_pct'] = round(lv['target_pct'] / 100 * (v[4] - v[0]) / base * 100 * sign, 2)   # 부호: 몸이 변하는 방향이 +
    return {
        'area_used': [round(x, 3) for x in v],
        'dropped_stages': [s + 1 for s in range(5) if s not in keep],
        'chain': [s + 1 for s in keep],
        'direction': '커짐(마른체형)' if sign > 0 else '작아짐(둥근체형)',
        'total_change_pct': round((v[4] - v[0]) / base * 100 * sign, 2),
        'levels': levels,
    }


# 자세 → 계획 이름. 달리기 세 컷(run·run-mid·run2)은 한 동작으로 이어서 보이므로 같은 계획을 쓴다(컷마다 몸 크기가 깜빡이지 않게).
PLAN_OF_POSE = {'stand': 'stand', 'run': 'run', 'run-mid': 'run', 'run2': 'run'}


def main():
    res = {}
    for p in M.persons():
        v = areas(p, 'stand')
        r = {'pose_areas': {'stand': [round(x, 3) for x in v]}}
        runs = []
        for pose in ('run', 'run-mid', 'run2'):
            w = areas(p, pose)
            r['pose_areas'][pose] = [round(x, 3) for x in w]
            runs.append(np.array(w) / w[0])        # 컷마다 키·자세가 달라 시작 대비로 맞춘다
        vr = np.mean(runs, axis=0) * v[0]          # 서기와 같은 눈금으로 되돌림
        pe = {'stand': plan_entry(v), 'run': plan_entry(list(vr))}
        pe['run']['note'] = 'run·run-mid·run2 세 컷의 시작 대비 면적 평균으로 정함'
        r['plans'] = pe
        r['run_chain_same_as_stand'] = pe['run']['chain'] == pe['stand']['chain']
        r['pose_to_plan'] = PLAN_OF_POSE
        res[p] = r
    out = {'_설명': 'plans[이름].levels[L]: 원래 단계 a와 b 사이 t(0=a, 1=b)로 계산. t=0이면 a 그대로. actual_change_pct는 build.py가 채운다. '
                    'pose_to_plan: 자세가 쓰는 계획. 옷·겹 그림·머리 소품은 자세와 같은 계획을 쓴다.',
           '_목표몫': M.FRACS, 'persons': res}
    os.makedirs(M.OUT, exist_ok=True)
    path = os.path.join(M.OUT, 'levels.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('wrote', path, len(res), 'persons')
    for p, r in res.items():
        print(f"{p:24s} stand {r['plans']['stand']['chain']} {r['plans']['stand']['total_change_pct']:5.1f}%  run {r['plans']['run']['chain']} {r['plans']['run']['total_change_pct']:5.1f}%")


if __name__ == '__main__':
    main()
