import sys, random, copy, itertools, time
sys.stdout.reconfigure(encoding='utf-8')
from race import race, course, RP, STRATS
TYPES={'균형형':[50,50,50,50,50],'지구력형':[50,50,70,30,50],'스퍼트형':[50,50,30,70,50],'심폐형':[70,50,50,50,30]}
def plan(s1,k1,c1,c2,k3,ka,cap):
    return {"선행":dict(r=[s1,1.0,1.0],kick_at=0.90,kick_mult=k1),
            "균형":dict(r=[1,1,1],kick_at=0.88,kick_mult=1.0,adaptive=2,adapt_cap=cap),
            "추입":dict(r=[c1,c2,1.0],kick_at=ka,kick_mult=k3)}
def evaluate(P,n=80,seed=7):
    rng=random.Random(seed); rel={}
    for tn,st in TYPES.items():
        for D in (5000,10000):
            crs=course(D); wins={s:0 for s in STRATS}; picks={s:0 for s in STRATS}
            for r in range(n):
                ss=[STRATS[(r+i)%3] for i in range(8)]
                rng.shuffle(ss)
                t=race([dict(stats=st,strat=s,name=str(i)) for i,s in enumerate(ss)],crs,rng,P)
                wins[ss[min(range(8),key=lambda i:t[i])]]+=1
                for s in ss: picks[s]+=1
            rel[(tn,D)]={s:wins[s]/picks[s]*8 for s in STRATS}
    fld={}
    crs=course(5000)
    for opp in STRATS:
        for me in STRATS:
            if me==opp: continue
            w=0
            for r in range(n):
                t=race([dict(stats=[50]*5,strat=me,name='me')]+[dict(stats=[50]*5,strat=opp,name=str(i)) for i in range(7)],crs,rng,P)
                w+=min(range(8),key=lambda i:t[i])==0
            fld[(opp,me)]=w/n*8
    return rel,fld
def score(rel,fld):
    pen=0
    b=rel[('균형형',5000)]; b2=rel[('균형형',10000)]
    for d in (b,b2):
        for v in d.values(): pen+=max(0,abs(v-1)-0.2)*3
    # 유형별 선호
    for D in (5000,10000):
        r=rel[('지구력형',D)]; pen+=max(0, max(r['균형'],r['추입'])-r['선행']+0.2)
        r=rel[('스퍼트형',D)]; pen+=max(0, max(r['균형'],r['선행'])-r['추입']+0.2)
        for tn in TYPES:
            for v in rel[(tn,D)].values(): pen+=max(0,0.35-v)*2 + max(0,v-2.2)
    # 남과 다른 작전이 대체로 1 이상
    for v in fld.values(): pen+=max(0,0.8-v)+max(0,v-2.5)
    return pen
if __name__=='__main__':
    base=dict(cap1=0.5,kick1=0.07,sigma=0.02,draft_save=0.06,pass_cost=0.25,block_p=0.08,block_max=0.4)
    res=[]
    t0=time.time()
    grid=list(itertools.product([1.02,1.03],[0.9],[0.98,0.99],[1.0],[1.3,1.45],[0.80],[1.02,1.03],[0.03,0.06],[0.92,1.0]))
    for s1,k1,c1,c2,k3,ka,cap,war,tu in grid:
        P=copy.deepcopy(RP);P.update(base);P.update(plan=plan(s1,k1,c1,c2,k3,ka,cap),war=war,tank_use=tu)
        rel,fld=evaluate(P)
        sc=score(rel,fld)
        res.append((sc,(s1,k1,c1,c2,k3,ka,cap,war,tu),rel,fld))
    res.sort(key=lambda x:x[0])
    for sc,prm,rel,fld in res[:3]:
        print('SCORE',round(sc,2),prm)
        for k,v in rel.items(): print('  ',k,{a:round(b,2) for a,b in v.items()})
        print('  field',{k:round(v,2) for k,v in fld.items()})
    print('time',time.time()-t0, len(grid))
