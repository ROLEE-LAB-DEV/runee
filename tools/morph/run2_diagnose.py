"""원본 run2 1~5단계의 자세 묶기 진단. 단계 쌍 10개마다 '흐름으로 b를 a 자리에 끌어온 뒤 a와 색 차이'를 재고,
같은 쌍의 run(기준 자세) 값을 빼서 '자세가 달라서 생긴 초과분'(excess)을 낸다. 초과분이 크면 팔 자세가 다른 쌍.
사용: run2_diagnose.py [시작 끝]  → art/몸9단계/run2-진단/<사람>.json (사람마다 저장)
"""
import os, sys, json, itertools
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
import morphlib as M
ORIG = os.path.join(M.OUT, '_orig-run2', 'app', 'assets', 'character', 'whole')
DIAG = os.path.join(M.OUT, 'run2-진단')

def pair_score(a, b):
    f = M.flow(a, b)
    wb = M.warp(b, -f, 1.0, True)   # b를 a 위치로 끌어와 a와 견준다 (premult)
    ap = a.copy(); ap[..., :3] *= ap[..., 3:4]
    al_a = a[..., 3]; al_b = np.clip(wb[..., 3], 0, 1)
    iou = float(np.minimum(al_a, al_b).sum() / max(np.maximum(al_a, al_b).sum(), 1))
    m = (np.maximum(al_a, al_b) > 0.5)
    d = np.abs(wb[..., :3] - ap[..., :3]).sum(axis=2)[m].mean() / 3 * 255 if m.any() else 0
    return iou, float(d)

def load_person(p, pose='run2'):
    ims = [M.load(os.path.join(ORIG, f'{p}-{s}-{pose}.webp')) for s in range(1, 6)]
    H = ims[0].shape[0]; W = max(i.shape[1] for i in ims)
    return [M.pad_to(i, H, W) for i in ims]

def people():
    return sorted(json.load(open(os.path.join(M.OUT, 'levels.json'), encoding='utf-8'))['persons'])

if __name__ == '__main__':
    ps = people()
    lo, hi = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (0, len(ps))
    os.makedirs(DIAG, exist_ok=True)
    for p in ps[lo:hi]:
        out = {}
        for pose in ('run', 'run2'):
            ims = load_person(p, pose)
            for i, j in itertools.combinations(range(5), 2):
                iou, d = pair_score(ims[i], ims[j])
                out.setdefault(f'{i+1}-{j+1}', {})[pose] = {'iou': round(iou, 4), 'diff': round(d, 2)}
        for k, v in out.items():
            v['excess'] = round(v['run2']['diff'] - v['run']['diff'], 2)
        json.dump(out, open(os.path.join(DIAG, p + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(p, {k: v['excess'] for k, v in out.items()}, flush=True)
