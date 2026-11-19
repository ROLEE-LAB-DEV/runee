import sys, random, copy
sys.stdout.reconfigure(encoding='utf-8')
from race import race, course, RP, STRATS
from growth import STATS
def gain(P, lv=50, stat=None, pts=4, n=300, seed=3):
    rng=random.Random(seed); w=0
    for r in range(n):
        st=[lv]*5; g=list(st)
        if stat is not None: g[stat]+=pts
        s=rng.choice(STRATS)
        ents=[dict(stats=g,strat=s,name='G'),dict(stats=st,strat=s,name='N')]+[dict(stats=st,strat=rng.choice(STRATS),name=str(i)) for i in range(6)]
        t=race(ents,course(rng.choice([5000,10000]),rng.choice(['평지','언덕'])),rng,P)
        w+=t[0]<t[1]
    return w/n
def all_gain(P,lv=50,pts=4,n=300):
    return {STATS[s]:round(gain(P,lv,s,pts,n),2) for s in range(5)}
if __name__=='__main__':
    print('현재',all_gain(RP))
