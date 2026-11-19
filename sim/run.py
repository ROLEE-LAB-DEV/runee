"""Reproduce all experiments and the Korean report: python sim/run.py.

No dependencies; independent fixed-seed streams keep paired parameter sweeps
comparable. All generated files remain in sim/ or the requested report path.
"""
import json
import math
import random
import time
from pathlib import Path
from growth import (Growth, Session, ALPHA, daily_cap, zone, session_xp,
                    reward_schedule, trajectory, make_days, skill_a, STATS)
from race import Runner, race, finish_time, STRATEGIES

ROOT = Path(__file__).resolve().parent.parent
SEED = 20261117
TARGETS = ((21,36,58),(23,42,68),(26,47,77))
CHECKPOINTS = (4,12,52)
LEVELS = ('초보','중급','상급')


def mean(x):
    return sum(x)/len(x)


def validate():
    assert [zone(x) for x in (.7,.8,.9,1,1.1)] == [1,2,3,4,5]
    assert zone(.5,130) == 0
    assert zone(1.05) == 4 and zone(1.05001) == 5
    assert (daily_cap(150),daily_cap(300),daily_cap(400)) == (150,225,235)
    assert session_xp(Session(((3,100),),20)) == [36,90,81,0,0,18,0]
    xp = session_xp(Session(((2,27),(4,18),(1,10)),10))
    assert abs(xp[0]-44.1)<1e-9 and abs(xp[2]-30)<1e-9
    hard = Session(((4,20),),3)
    assert session_xp(hard,consecutive=True)[0] == session_xp(hard)[0]/2
    assert abs(session_xp(hard,rest_buff=True)[0]/session_xp(hard)[0]-1.1)<1e-9
    clipped,diag = reward_schedule([Session(((2,30),),3),Session(((2,60),),6)]+[None]*5)
    assert diag['spike']==1
    high,diag = reward_schedule(([Session(((4,20),),3)]+[None]*6)*4 + [Session(((4,100),),3)]+[None]*6)
    assert diag['weekly']==1
    g=Growth(2)
    g.b=[60.]*7; g.peak=[60.]*7
    for _ in range(7): g.step([0]*7)
    assert abs(g.b[0]-60)<1e-9
    for _ in range(7): g.step([0]*7)
    assert abs(g.b[0]-58.8)<1e-9
    for _ in range(2000): g.step([0]*7)
    assert all(v>=42 for v in g.b)
    rng=random.Random(1)
    r=Runner([50]*7,[50]*7)
    seconds, trace=finish_time(r,5000,0,rng,trace=True)
    assert len(trace)==50 and all(0<=v[2]<=230 for v in trace)
    assert seconds>0
    fast=Runner([60]*7,[60]*7)
    assert finish_time(fast,5000,0,rng)<seconds
    assert finish_time(Runner([50]*7,[50]*7,gear=.2),5000,0,rng,.2)<seconds
    g=Growth(2)
    g.step([10.]*7)
    expected_f=2/9+ALPHA*(10-2/9)
    assert abs(g.b[0]-100*expected_f/(expected_f+2))<1e-9
    advanced=make_days(2,random.Random(1),1,False,steady=True)
    assert sum(s.hard for s in advanced if s)==2
    assert session_xp(hard,consecutive=True)[4] == session_xp(hard)[4]/2
    return 20


def cohort():
    rng=random.Random(SEED)
    people=[]
    for level,count in enumerate((50,35,15)):
        for i in range(count):
            age=rng.randint(20,60); female=bool(rng.getrandbits(1))
            pause=None
            if rng.random()<.2:
                start=rng.randint(14,36); pause=(start,start+rng.randint(2,4))
            days=make_days(level,rng,absences=True,break_span=pause)
            xp,diag=reward_schedule(days)
            people.append(dict(level=level,age=age,female=female,pause=pause,xp=xp,diag=diag))
    return people


def curves(people,k,save=False):
    grouped=[[] for _ in range(3)]
    for person in people:
        path=trajectory(person['xp'],k)
        grouped[person['level']].append([mean(path[w]) for w in CHECKPOINTS])
        if save: person['path']=path
    return [[mean([p[j] for p in group]) for j in range(3)] for group in grouped]


def fit(people):
    cache={}
    def error(k):
        if k not in cache:
            c=curves(people,k)
            cache[k]=mean([(c[i][j]-TARGETS[i][j])**2 for i in range(3) for j in range(3)])
        return cache[k]
    grid=[10**(-2+i*4/16) for i in range(17)]
    index=min(range(len(grid)),key=lambda i:error(grid[i]))
    lo=math.log(grid[max(0,index-1)]); hi=math.log(grid[min(16,index+1)])
    for _ in range(10):
        left=lo+(hi-lo)/3; right=hi-(hi-lo)/3
        if error(math.exp(left))<error(math.exp(right)): hi=right
        else: lo=left
    k=min(cache,key=cache.get)
    return k,math.sqrt(cache[k]),len(cache)


def a_vector(level,week,age=35,female=False):
    v0=(26,40,50)[level]; gain=(10,5,2)[level]
    value=skill_a(v0+gain*(1-math.exp(-week/24)),age,female)
    return [value]*7


def steady_path(level,k,weeks=156):
    xp,_=reward_schedule(make_days(level,random.Random(SEED+level),weeks,False,steady=True))
    return trajectory(xp,k),xp


def duel(first,second,distance,cap,n=900):
    rng=random.Random(SEED+91)
    wins=0
    for _ in range(n):
        order,_=race([first,second],distance,.015,rng,cap)
        wins+=order[0]==0
    return wins/n*100


def matching(people):
    # Same A bucket, narrow B range: nearest eight within each 5-point A band.
    bands={}
    for p in people:
        a=a_vector(p['level'],52,p['age'],p['female'])
        r=Runner(a,p['path'][52])
        bands.setdefault(int(a[0]//5),[]).append(r)
    rooms=[]
    for members in bands.values():
        members.sort(key=lambda r:mean(r.b))
        for i in range(0,len(members)-7,4): rooms.append(members[i:i+8])
    assert rooms
    rows=[]
    for distance in (5000,10000):
        rankings=[]
        for room in rooms:
            # Ability rank is all seven stats' mean, equipment absent, tactics balanced.
            ranking=sorted(range(8),key=lambda i:mean(room[i].stats()),reverse=True)
            rankings.append(ranking)
        for sigma in (.005,.015,.03):
            rng=random.Random(SEED+3)
            top=upset=slots=0
            for trial in range(900):
                room_index=trial%len(rooms); room=rooms[room_index]
                order,_=race(room,distance,sigma,rng)
                ranking=rankings[room_index]
                top+=order[0]==ranking[0]
                lower=set(ranking[4:]); num=sum(i in lower for i in order[:3])
                upset+=num>0; slots+=num
            rows.append([distance,sigma,top/9,upset/9,slots/27])
    spreads=[max(mean(r.stats()) for r in room)-min(mean(r.stats()) for r in room) for room in rooms]
    return rows,len(rooms),mean(spreads)


def equipment(path):
    rows=[]
    for cap in (0,.05,.10,.20):
        for distance in (5000,10000):
            full=Runner(a_vector(0,8),path[8],gear=cap)
            bare=Runner(a_vector(0,8),path[8])
            win=duel(full,bare,distance,cap)
            target=finish_time(full,distance,0,random.Random(0),cap)
            extra=None
            for week in range(8,len(path)):
                candidate=Runner(a_vector(0,week),path[week])
                if finish_time(candidate,distance,0,random.Random(0),cap)<=target+1e-9:
                    extra=week-8; break
            rows.append([cap,distance,win,extra])
    return rows


def scenario(path):
    rows=[]
    for cap in (.05,.10,.20):
        for week in (4,6,12,26):
            gukju=Runner(a_vector(0,week),path[week])
            dongwoo=Runner(a_vector(0,week-2),path[week-2],gear=cap)
            rows.append([cap,week,duel(dongwoo,gukju,5000,cap,600),duel(dongwoo,gukju,10000,cap,600)])
    return rows


def tactics():
    types={'지구력형':[50,50,75,25,50,50,50], '스퍼트형':[50,50,25,75,50,50,50], '균형형':[50]*7}
    rows=[]
    for name,stats in types.items():
        for distance in (5000,10000):
            rng=random.Random(SEED+17)
            winners=[0,0,0]
            for trial in range(600):
                entrants=[Runner(stats,stats,STRATEGIES[(i+trial)%3]) for i in range(8)]
                order,_=race(entrants,distance,.015,rng)
                winners[(order[0]+trial)%3]+=1
            times=[finish_time(Runner(stats,stats,s),distance,0,random.Random(1)) for s in STRATEGIES]
            rows.append([name,distance,*[x/6 for x in winners],*times])
    return rows


def rest_experiment(k):
    rows=[]
    for level in range(3):
        base_days=make_days(level,random.Random(SEED+level),26,False,steady=True)
        before_xp,_=reward_schedule(base_days)
        for weeks in (4,8):
            g=Growth(k)
            for xp in before_xp:g.step(xp)
            before=g.b[:]
            for _ in range(weeks*7):g.step([0]*7)
            after=g.b[:]
            # Preserve actual 30-day / 4-week histories through the break.
            days=base_days+[None]*(weeks*7)+make_days(level,random.Random(SEED+level),156,False,steady=True)
            full_xp,_=reward_schedule(days)
            return_xp=full_xp[(26+weeks)*7:]
            recovered=None; recovered_six=None
            for day,xp in enumerate(return_xp):
                g.step(xp)
                if day%7==6:
                    if recovered is None and mean(g.b)>=mean(before)-1e-9: recovered=(day+1)//7
                    if recovered_six is None and mean(g.b[:6])>=mean(before[:6])-1e-9: recovered_six=(day+1)//7
            rows.append([LEVELS[level],weeks,before,after,recovered,recovered_six])
    return rows


def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','|'+'|'.join(['---']*len(headers))+'|']+['| '+' | '.join(map(str,r))+' |' for r in rows])


def report(data):
    k=data['k']; c=data['curves']
    lines=['# 09. runee 능력치·경주 균형 점검 — 1차',
    '\n이 문서는 `05-운동과학-능력치.md` 6장을 코드로 옮긴 가상 실험이다. 실제 러너의 기록을 예측하거나 의학적 효과를 검증한 결과는 아니다. 핵심 판단은 **현재 성장 공식과 목표 곡선을 K 하나로 함께 맞추기 어렵다**는 것이다. 장비와 작전 권장값 역시 아래에 명시한 경주식에 한정한다.',
    '\n## 실행과 범위',
    '루트에서 `python sim/run.py`를 실행한다. 패키지 설치 없이 보고서와 `sim/results.json`을 다시 만든다. 같은 파이썬 환경과 고정 시드로 재현한다.',
    table(['항목','실제 실행값'],[
    ['시드',SEED],['러너 / 기간',f"{data['people']}명 / 52주"],['초보 / 중급 / 상급','50 / 35 / 15명'],
    ['나이 범위 / 여성 / 남성',f"{data['age_min']}~{data['age_max']}세 / {data['female']} / {data['people']-data['female']}명"],
    ['통째로 쉬는 사람',f"{data['breaks']}명 (각 2~4주)"],['전체 실행 시간',f"{data['elapsed']:.2f}초"],['규칙 검증 묶음',f"{data['checks']}개 통과"],
    ['맞춘 방 / 방 안 능력치 폭',f"{data['rooms']}개 / 평균 {data['spread']:.2f}점"]]),
    '\n## 내가 정한 가정',
    table(['빈 명세','이번 구현'],[
    ['훈련 일정','초보 주 2~3회, 중급 3~4회, 상급 5~6회. 무작위 주간 결석 확률은 각각 20%, 15%, 10%이며 해당 주 한 회를 쉰다. 인당 20% 확률로 장기 휴식을 배정한다. 실제 인원은 위 표와 같다.'],
    ['세션','초보 30~40분, 중급 40~60분, 상급 45~75분. 중·상급 마지막 달리기는 1.3배 길다. 중급 인터벌 18분, 상급은 추가 인터벌 12분·전력 4분. 나머지는 회복 15%·쉬움 85%다.'],
    ['언덕','거리당 상승·하강을 초보 2m, 중급 4m, 상급 8m로 정했다. 모두 명세의 인정 경사 안에 있다고 가정한다. 허벅지·종아리 XP를 각력 하나에 더한다.'],
    ['보상 적용 순서','60분 초과 재분배 → 각력 별도 XP → 일 상한 비율 → 거리 급증 비율 → 주간 초과 비율 → 휴식 버프 → 쉬운 주 보너스. 상한 비율은 별도 각력 XP에도 적용한다.'],
    ['상한과 휴식','하루 한 세션. 전날 쉬면 다음 세션에 버프를 준다. 첫 주는 주간 감액 없이, 다음부터 직전 최대 네 주의 실제 부하를 쓴다. 긴 달리기 초과분은 시간·XP에 비례해 제거한다. 첫 세션은 거리 기준을 만든다.'],
    ['주간 정산','쉬운 시간 비율은 일요일에 확정하고 그 주 XP에 소급 반영한다. 휴식 주의 부하 0도 다음 네 주 평균에 포함한다. 급증한 실제 거리도 다음 달 기준에 포함한다.'],
    ['F와 B의 충돌','F는 매일 α=1−exp(−1/42)로 갱신한다. 시작 F=K/9라 B=10이다. 달린 날 B는 포화식 목표, 쉰 날은 7일 유예 뒤 명세 감소율을 쓴다. 매일 최고 B의 70%를 보장한다. 휴식 중에도 F는 낮아지므로 복귀 첫 훈련일에 B가 더 떨어질 수 있다. 회복력은 아래 중립 규칙을 우선한다.'],
    ['회복력','시작은 다른 능력치와 같은 10점. 매일 현재 값과 중립 50의 차이를 1% 줄이고, 달린 날 XP 목표가 더 높으면 올린다. 같은 바닥선도 적용한다. 훈련 없이도 오를 수 있으므로 별도 문제로 다룬다.'],
    ['A 간소화','VDOT×1.15+10에 계수 하나를 곱한다. 계수=1+0.003×max(나이−30,0)+여성 0.08. VDOT는 초보 26·중급 40·상급 50에서 시작해 24주 시간상수로 각각 10·5·2만큼 접근한다. 기록 측정·90일 갱신을 대신한 게임 가정이다.'],
    ['장비','합산 상한은 일곱 보너스율의 합이다. 풀장비는 상한/7씩 배분하고 A와 B 혼합값에 곱한다. 100점을 넘는 장비 적용값도 허용한다. 능력치 하나 5% 제한은 이 균등 배분에서는 넘지 않는다.'],
    ['경주','일반 리그 A:B=1:1. 기본 CS=(2.2+0.032×지속속도)×(1+0.0015×(효율−50)) m/s. D′=70+3.2×스퍼트 m. 심폐력은 탱크 지출을 줄인다. 지구력은 60% 이후 피로를 줄인다. 피로·지형 보정 후 CS를 탱크 소모의 경계로 삼는다.'],
    ['코스·작전','5km·10km 모두 거리 30~40%는 +3% 오르막, 40~50%는 내리막. 선행은 초반 28% 가속, 추입은 마지막 1km 가속, 균형은 고른 페이스 뒤 가속한다. 상세 계수는 race.py에 고정했다. 날씨는 넣지 않았다.'],
    ['무작위성','σ는 정규분포 표준편차가 아닌 균등분포 최대 진폭이다. 경주마다 한 번 뽑고 회복력으로 진폭을 줄인다. 회복력 50이면 명목 진폭의 75%가 남는다. 경주 중 추가 주사위는 없다.'],
    ['통제 비교','장비·동우·국주·복귀는 결석 없는 고정 주간 패턴을 사용한다. 이들은 100명 집단 평균과 다르다. 장비 비교는 같은 나이·성별·A·B에서 출발한다. 작전 비교는 유형별 같은 능력치의 여덟 명이다.']]),
    '\n## (가) K와 성장 곡선',
    f"K를 0.01~100에서 로그 간격으로 탐색한 뒤 가장 좋은 구간을 좁혔다. 평가 {data['fit_evals']}회, 집단별 세 시점의 평균 제곱오차를 최소화한 **K={k:.4f} XP/일**, 아홉 점의 RMSE는 **{data['rmse']:.2f}점**이다. 전역 최적성을 증명한 값은 아니며, 이 구간에서 찾은 최선이다. 아래 값은 결석과 장기 휴식을 포함한 실제 집단의 일곱 능력치 평균이다.",
    table(['집단','4주 실제 / 목표 / 차이','12주 실제 / 목표 / 차이','52주 실제 / 목표 / 차이'],[[LEVELS[i]]+[f"{c[i][j]:.2f} / {TARGETS[i][j]} / {c[i][j]-TARGETS[i][j]:+.2f}" for j in range(3)] for i in range(3)]),
    '42일 평균은 누적 경험치가 아니어서 같은 훈련량이면 일찍 평평해진다. K를 키워 초반을 늦추면 장기 점수도 내려간다. 바닥선·휴식 규칙도 표시값에 개입한다. 현재 공식의 K만 조절해서는 목표를 맞추기 어렵다.',
    '\n## (나) 무작위성과 이변',
    '52주 A를 5점 구간으로 나누고 B가 가까운 여덟 명씩 묶었다. 인접 방은 네 명이 겹친다. 장비 없이 모두 균형 작전이다. 능력치 순위는 일곱 값의 평균 순위다. 이변은 하위 네 명 중 누군가 입상한 경주의 비율이다.',
    table(['거리','명목 σ','능력치 1위 우승','이변 경주','하위 절반의 입상석 비중'],[[f'{d//1000}km',f'{s*100:.1f}%',f'{w:.1f}%',f'{u:.1f}%',f'{p:.1f}%'] for d,s,w,u,p in data['matching']]),
    '각 조건은 900경주, 이항 근사의 최대 95% 오차 폭은 ±3.3%p다. 겹치는 방을 반복하므로 실제 사용자에 대한 신뢰구간은 아니다. σ끼리는 같은 난수열을 쓴다. 평균 능력치 순위와 코스에 유리한 배치는 다를 수 있다.',
    '\n## (다) 장비와 추가 훈련',
    '초보 고정 패턴 8주 차 두 명을 복제했다. σ=1.5%, 조건당 900경주다. 추가 주 수는 풀장비 선수의 상태를 고정하고 무장비 선수만 훈련해 무작위성 없는 기록을 따라잡은 최초 주다. A 성장도 포함한다.',
    table(['상한','거리','풀장비 승률','무장비 추가 훈련'],[[f'{cap*100:.0f}%',f'{d//1000}km',f'{win:.1f}%',f'{extra}주' if extra is not None else '148주 안에 미도달'] for cap,d,win,extra in data['equipment']]),
    '지속속도·효율에 장비를 몰면 결과가 달라진다. 균등 배분 실험이 모든 허용 조합의 최악값을 보장하지는 않는다.',
    '\n## (라) 동우·국주',
    '국주보다 2주 늦게 시작한 **동우의 승률**이다. 국주 승률은 나머지다. σ=1.5%, 칸당 600경주이며 최대 이항 오차 폭은 약 ±4.0%p다.',
    table(['장비 상한','국주 기준 주차','동우 5km 승률','동우 10km 승률'],[[f'{cap*100:.0f}%',week,f'{w5:.1f}%',f'{w10:.1f}%'] for cap,week,w5,w10 in data['scenario']]),
    '후반에는 성장 포화로 두 주의 훈련 차이가 작아져 장비 효과가 앞설 수 있다. 결석 차이는 제거했다.',
    '\n## (마) 작전과 능력치 유형',
    '유형별로 같은 능력치의 여덟 명을 달리게 했다. 기본은 모두 50, 지구력형은 지구력 75·스퍼트 25, 스퍼트형은 반대다. 세 작전의 총 출전 수는 같다. 표는 600경주의 우승 작전 비중이다.',
    table(['유형','거리','선행 우승','균형 우승','추입 우승','무작위성 없는 선행 / 균형 / 추입 초'],[[name,f'{d//1000}km',f'{f:.1f}%',f'{b:.1f}%',f'{l:.1f}%',f'{tf:.2f} / {tb:.2f} / {tl:.2f}'] for name,d,f,b,l,tf,tb,tl in data['tactics']]),
    '유형에 따라 우세 작전은 달라지지만 선행 편향이 크다. 초반 피로 비용·막판 속도·탱크 회복을 조정해야 한다. 자리 싸움·추월 비용·바람막이는 이번에 넣지 않았다.',
    '\n## (바) 휴식과 복귀',
    '26주 훈련 뒤 완전히 쉬었다. 복귀 주 수는 주말 평균이 휴식 전 이상이 된 최초 시점이다. 전체 평균과 회복력을 뺀 여섯 능력치 평균을 구분했다. 복귀에도 안전 보정을 적용했다.',
    table(['집단','휴식','휴식 전 평균','휴식 후 평균','차이','전체 평균 회복','여섯 능력치 회복'],[[name,f'{weeks}주',f'{mean(before):.2f}',f'{mean(after):.2f}',f'{mean(after)-mean(before):+.2f}',f'{recover}주' if recover is not None else '156주 내 미회복',f'{six}주' if six is not None else '156주 내 미회복'] for name,weeks,before,after,recover,six in data['rest']]),
    table(['집단·휴식']+list(STATS),[[f'{name} {weeks}주']+[f'{b:.1f}→{a:.1f}' for b,a in zip(before,after)] for name,weeks,before,after,_,_ in data['rest']]),
    '평균 회복이 모든 능력치의 회복을 뜻하지는 않는다. 장기 휴식에서 최고치의 70% 바닥선이 작동하는지도 단위 검증했다.',
    '\n## (사) 이상했던 점과 고칠 제안',
    table(['실제 관찰·구조','영향','다음 수정안'],[
    ['목표 곡선과 최적 K의 오차는 (가) 표 참조','42일 평균만으로 1년 동안 성장을 이어가기 어렵다.','누적 숙련도와 최근 컨디션을 분리한다. 숙련도의 성장 시간상수를 목표에 맞추고 42일 부하는 컨디션 쪽에 둔다.'],
    ['초보의 52주 능력치 평균: '+', '.join(f'{s} {v:.2f}' for s,v in zip(STATS,data['beginner_stats'])),'초보의 Z1·Z2에는 스퍼트 XP가 없으므로 시작점에서 내려가 바닥선에 머문다. 각력은 지형 가정 덕분에 오른다. 평지라면 다르다.','짧고 안전한 질주·언덕 과제를 안내하거나, 기초 운동에서 작은 공통 성장 몫을 준다.'],
    [f"전체 {data['diagnostics']['sessions']}회 중 일 상한 {data['diagnostics']['capped']}회, 거리 감액 {data['diagnostics']['spike']}회, 주간 감액 {data['diagnostics']['weekly']}회, 연속 고강도 감액 {data['diagnostics']['consecutive']}회",'감액 건수는 겹칠 수 있다. 결석과 휴식 뒤 복귀에도 낮아진 주간 기준이 적용된다.','복귀 첫 주는 휴식 전 안정 부하를 기준으로 완충한다. 추가 실험에서 검증한다.'],
    ['Z3 100분 예시의 실효 XP: '+str(data['long_example']),'긴 달리기의 총 보상은 늘지만 분당 보상은 줄고 지속속도 몫도 지구력으로 옮겨진다.','손해라고 단정하지 말고 전체 XP·분당 XP·능력치 배분을 함께 안내한다.'],
    ['F와 표시 B의 휴식 처리 기준이 다르다.','표시 B는 완만하게 감소해도 F는 휴식 내내 감소한다. 복귀하면 포화식 목표로 이동해 추가 하락할 수 있다.','복귀 시 F와 표시 B를 어떻게 연결할지 명세에 먼저 정한다. 숙련도·컨디션 분리가 권장된다.'],
    ['회복력은 훈련 없이도 중립으로 이동한다.','시작을 10으로 두면 쉬기만 해도 평균 B가 오른다.','회복력은 처음부터 50인 컨디션 지표로 빼고 성장 목표는 나머지 여섯 능력치로 다시 잡는다.'],
    ['급증한 실제 거리를 다음 기준에 포함한다.','보상을 포기하고 한 번 멀리 뛰면 다음 기준을 올릴 수 있다.','보상 인정 거리로 기준을 갱신하는 안을 따로 비교한다.'],
    ['그날 능력치 평균 1위와 최단 완주 선수가 항상 같지는 않다.','지속속도·효율은 직접 속도에, 각력은 일부 언덕에만 작용한다.','리그·코스별 예상 기록과 유형을 매칭 지표에 함께 넣는다.']]),
    '\n## 권장 상수와 최종 판단',
    table(['상수','1차 권장','판단 범위'],[
    ['K',f'{k:.4f} XP/일','현재 공식의 비교 기준값. 목표 곡선 달성값으로 승인하지 않는다.'],
    ['σ','1.5% 균등 최대 진폭','중간 실험값을 베타 시작점으로 사용한다. 표의 성장 우위·이변을 보고 리그별 조정한다.'],
    ['장비 합산 상한','5%','균등 배분에 한정한 보수적인 시작점. 능력치별 5% 제한만으로는 편중을 막지 못한다.'],
    ['감소율','유예 7일 뒤 주 2% / 1% / 0.5%','앞의 세 능력치 / 스퍼트·각력 / 효율. 최고 70% 바닥선 유지.'],
    ['회복력 중립 이동','현재 하루 차이의 1%','회복력을 성장 평균에서 분리하기 전까지 실험값으로만 사용.']]),
    data['tactic_conclusion']+' 추입의 관측 우승 비중은 여섯 조건 중 최대 '+str(max(row[4] for row in data['tactics']))+'%였다. 탱크가 가득 찬 초반에 느리게 달려도 추가 저장을 할 수 없는 구조다. 추입은 남은 탱크에 맞춰 가속 시작점·속도를 정하고, 선행은 초반 피로 비용을 검토해야 한다.',
    '수치는 가상 모델의 결과다. 다음 단계는 성장 공식의 충돌을 정리한 뒤 장비 편중과 작전을 다시 점검하는 것이다.',
    ]
    return '\n\n'.join(lines)+'\n'


def main():
    started=time.perf_counter()
    checks=validate(); people=cohort()
    k,rmse,evaluations=fit(people)
    c=curves(people,k,True)
    path,_=steady_path(0,k)
    match,rooms,spread=matching(people)
    tactic_rows=tactics()
    winners=[STRATEGIES[max(range(3),key=lambda j:row[2+j])] for row in tactic_rows]
    conclusion=('모든 유형·거리에서 우승 비중이 가장 큰 작전은 **'+winners[0]+'**이었다. 현재 작전식은 편향되어 있으므로 세 작전이 균형을 이룬다고 결론내릴 수 없다.' if len(set(winners))==1 else '유형·거리별 우승 비중 1위 작전은 '+', '.join(winners)+' 순이다. 한 작전이 모든 조건에서 1위인 상태는 아니지만 우세 폭을 줄이는 추가 조정이 필요하다.')
    diagnostics={key:sum(p['diag'][key] for p in people) for key in people[0]['diag']}
    data=dict(seed=SEED,k=k,rmse=rmse,fit_evals=evaluations,curves=c,checks=checks,
              people=len(people),female=sum(p['female'] for p in people),
              age_min=min(p['age'] for p in people),age_max=max(p['age'] for p in people),
              breaks=sum(p['pause'] is not None for p in people),
              rooms=rooms,spread=spread,matching=match,equipment=equipment(path),
              scenario=scenario(path),tactics=tactic_rows,rest=rest_experiment(k),
              diagnostics=diagnostics,beginner_stats=[mean([p['path'][52][j] for p in people if p['level']==0]) for j in range(7)],
              long_example=session_xp(Session(((3,100),),20)),tactic_conclusion=conclusion)
    data['elapsed']=time.perf_counter()-started
    (ROOT/'sim'/'results.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
    (ROOT/'research'/'09-균형점검-시뮬레이션.md').write_text(report(data),encoding='utf-8')
    print(json.dumps({key:data[key] for key in ('k','rmse','elapsed','checks','curves','tactic_conclusion')},ensure_ascii=True))
    if data['elapsed']>=60:
        raise SystemExit('Execution exceeded 60 seconds')

if __name__=='__main__': main()
