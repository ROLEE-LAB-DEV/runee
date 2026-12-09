"""run2 다시 만들기 전부: 사람마다 run2fix.build_person → art/몸9단계/_run2-new/whole/, 행은 _run2-new/rows/<사람>.json
사용: run2_build_all.py [시작 끝]  (사람 번호 범위, 한 사람씩)"""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import run2fix as R
import morphlib as M
from concurrent.futures import ThreadPoolExecutor
NEW = os.path.join(M.OUT, '_run2-new')
if __name__ == '__main__':
    R._load()
    ps = sorted(R.LV)
    lo, hi = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (0, len(ps))
    pool = ThreadPoolExecutor(2)
    os.makedirs(os.path.join(NEW, 'rows'), exist_ok=True)
    for p in ps[lo:hi]:
        rows = R.build_person(p, NEW, pool)
        json.dump(rows, open(os.path.join(NEW, 'rows', p + '.json'), 'w', encoding='utf-8'), ensure_ascii=False)
        print(p, [(r['L'], r['method'][:4]) for r in rows if r['status'] == '바꿈'], flush=True)
