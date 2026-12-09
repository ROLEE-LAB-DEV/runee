"""run2-진단/*.json → 사람마다 자세 묶음(같은 팔 자세끼리). 초과분이 TH 미만이면 같은 자세."""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import morphlib as M
DIAG = os.path.join(M.OUT, 'run2-진단')
TH = 4.5

def classes(d, th=TH):
    par = list(range(6))
    def f(x):
        while par[x] != x: x = par[x]
        return x
    for k, v in d.items():
        i, j = map(int, k.split('-'))
        if v['excess'] < th: par[f(i)] = f(j)
    g = {}
    for s in range(1, 6): g.setdefault(f(s), []).append(s)
    cl = sorted(g.values())
    # 일관성: 같은 묶음 안 모든 쌍이 TH 미만, 다른 묶음 사이 모든 쌍이 TH 이상인지
    amb = []
    for k, v in d.items():
        i, j = map(int, k.split('-'))
        same = any(i in c and j in c for c in cl)
        if (same and v['excess'] >= th) or ((not same) and v['excess'] < th + 3):
            amb.append((k, v['excess']))
    return cl, amb

if __name__ == '__main__':
    res = {}
    for f in sorted(os.listdir(DIAG)):
        p = f[:-5]
        d = json.load(open(os.path.join(DIAG, f), encoding='utf-8'))
        cl, amb = classes(d)
        res[p] = {'classes': cl, 'ambiguous': amb}
        print(f'{p:22s} {cl}  {amb if amb else ""}')
    json.dump(res, open(os.path.join(M.OUT, 'run2-자세묶음.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
