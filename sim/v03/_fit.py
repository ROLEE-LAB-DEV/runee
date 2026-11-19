import sys, itertools
sys.stdout.reconfigure(encoding='utf-8')
from population import population
from growth import display
P=population(300)
T={'초보':{4:18,12:27,26:36,52:45},'중급':{4:21,12:32,26:44,52:54},'상급':{4:23,12:35,26:48,52:60}}
for lv in T:
    g=[p for p in P if p['level']==lv]
    print(lv,[round(sum(sum(p['snaps'][w-1][0])/5 for p in g)/len(g)) for w in (4,12,26,52)], [round(sum(sum(p['snaps'][w-1][1])/5*7 for p in g)/len(g),1) for w in (4,12,26,52)])
def ev(cv):
    err=0; out={}
    for lv,tt in T.items():
        g=[p for p in P if p['level']==lv]
        row=[]
        for w,tv in tt.items():
            m=sum(sum(display(*p['snaps'][w-1][:2],cv))/5 for p in g)/len(g)
            row.append(round(m,1)); err+=(m-tv)**2
        out[lv]=row
    return err,out
best=None
for a,c,p,F,h in itertools.product([10,11,12,13,14,15],[60,80,100,130,160],[0.36,0.38,0.40,0.42,0.44],[6,8,10],[30,40,55]):
    cv=dict(a=a,c=c,p=p,Fmax=F,h=h)
    e,o=ev(cv)
    if best is None or e<best[0]: best=(e,cv,o)
print(best)
