"""장비 상한 최악 조건 점검: 낮은 체급, 높은 컨디션(흔들림 작음), 모두 균형, 5km 평지."""
import sys, random, math
sys.stdout.reconfigure(encoding='utf-8')
from race import race, course
from growth import STATS
def twin(lv, gear, n, seed, cond=65, strat='균형'):
    rng=random.Random(seed); w=0; crs=course(5000)
    for r in range(n):
        st=[lv]*5; g=[lv+x for x in gear]
        ents=[dict(stats=g,strat=strat,cond=cond,name='G'),dict(stats=st,strat=strat,cond=cond,name='N')]+[dict(stats=st,strat=strat,cond=cond,name=str(i)) for i in range(6)]
        t=race(ents,crs,rng); w+=t[0]<t[1]
    p=w/n; return p, p+1.96*math.sqrt(p*(1-p)/n)
if __name__=='__main__':
    for T,per in ((4,2),(3,1.5)):
        for lv in (20,):
            cands={'고르게':[T/5]*5,'지구력+스퍼트':[0,0,per,T-per,0],'심폐력+지구력':[per,0,T-per,0,0],'지속력+지구력':[0,per,T-per,0,0],'지구력+각력':[0,0,per,0,T-per]}
            for name,g in cands.items():
                p,hi=twin(lv,g,2000,11)
                print(f'T={T} 하나당={per} 능력치{lv} {name}: {p*100:.1f}% (95% 위쪽 {hi*100:.1f}%)',flush=True)
