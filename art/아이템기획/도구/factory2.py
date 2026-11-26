# -*- coding: utf-8 -*-
# 2차 시안 → 공장 줄·명세 (2026-11-25 디자인 방, 본기지 지시): python art/아이템기획/도구/factory2.py
#   art/전신/공장/줄.txt        : 모양 옷(A) 품질 순(합친 점수, design/A10)
#   art/전신/공장/줄-소품.txt   : 덧그림(B)·아이콘(C) 품질 순
#   art/전신/공장/명세/<키>.json : 새 키만 만든다(기획 방이 쓴 기존 명세는 덮어쓰지 않는다)
#   꼴은 specs.py(기획 방)와 같고, 한 벌 코디 칸(shoes·socks·accessories)과 시안 참고 칸을 더했다.
import json, os, re, importlib.util
import numpy as np
from PIL import Image
def _mod(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
sp = _mod('specs', 'art/아이템기획/도구/specs.py') if False else None  # specs.py는 실행하면 파일을 다시 쓰므로 불러오지 않고 글만 가져온다
src = open('art/아이템기획/도구/specs.py', encoding='utf-8').read()
ns = {}; exec(src.split('def A(')[0], ns)  # FORBID, COMMON_CHECK, ARMS_SMOOTH
FORBID, COMMON_CHECK, ARMS_SMOOTH = ns['FORBID'], ns['COMMON_CHECK'], ns['ARMS_SMOOTH']
s2 = _mod('s2', 'art/아이템기획/도구/sketch2.py')
OUT = 'art/전신/공장/명세/'

# 시안 키 → 공장 키, 폴더 이름. 점수는 design/A10(합친 점수)
SLUG = {
 'h4': ('winter-ivory', '겨울아이보리'), 's1': ('wave-crew', '웨이브크루'), 'm2': ('charcoal-sage', '차콜세이지'), 'm4': ('all-black', '올블랙'),
 'g3': ('sand-anorak', '샌드아노락'), 'd3': ('blackgold-race', '블랙골드'), 'm1': ('oat-mono', '오트밀'), 'r1': ('ringer-80s', '링거'),
 'g2': ('moss-fleece', '모스플리스'), 'h3': ('maple-zip', '단풍하프집'), 'd1': ('pb-coral', 'PB코랄'), 'n4': ('white-shell', '테크셸'),
 'c1': ('cobalt-lime', '코발트라임'), 'm3': ('mocha-set', '모카세트'), 'h1': ('cherry-jacket', '벚꽃재킷'), 'r3': ('vintage-marathon', '빈티지마라톤'),
 'g4': ('terracotta-trail', '테라코타'), 'c3': ('neon-black', '네온블랙'), 'd2': ('half-blue', '하프블루'), 'c2': ('coral-plum', '코랄퍼플'),
}
SCORE = {'h4': 96, 's1': 86, 'm2': 86, 'm4': 84, 'g3': 81, 'd3': 81, 'm1': 79, 'r1': 77, 'g2': 74, 'h3': 74, 'd1': 69, 'n4': 69,
         'c1': 66, 'm3': 64, 'h1': 60, 'r3': 57, 'g4': 51, 'c3': 49, 'd2': 49, 'wind2': 47, 'c2': 47}
# 같은 점수일 때: 윤곽 시험 통과 + 지금 옷 7벌과 안 겹치는 것을 먼저(까닭은 줄 설명에)
ORDER = ['h4', 's1', 'm2', 'm4', 'g3', 'd3', 'm1', 'r1', 'g2', 'h3', 'd1', 'n4', 'c1', 'm3', 'h1', 'r3', 'g4', 'c3', 'd2', 'wind2', 'c2']
TIE = {'s1': 'm2와 86 같음: 두 평가가 같고(30:30) 넉넉한 윤곽이 지금 옷과 다름',
       'g3': 'd3와 81 같음: 아노락 밑단·후드 윤곽이 지금 옷과 다름(d3는 basic과 소매·기장이 같음)',
       'g2': 'h3와 74 같음: h3 긴팔 쿼터집은 지금 하프집과 윤곽이 겹침',
       'd1': 'n4와 69 같음: 싱글렛+반팔 겹침이 새 윤곽(n4 열린 재킷은 지금 재킷과 가까움)',
       'c3': 'd2와 49 같음: d2는 한정·기념이라 그다음',
       'wind2': 'c2와 47 같음: 지금 바람막이를 다시 그린 안(본기지 지시로 점수대로 넣음)'}
TIER = {'h4': '프리미엄 세트', 's1': '프리미엄 세트', 'm2': '프리미엄 세트', 'm4': '프리미엄 세트', 'g3': '프리미엄 세트', 'd3': '프리미엄 세트', 'm1': '프리미엄 세트',
        'r1': '희귀', 'g2': '희귀', 'h3': '희귀', 'n4': '희귀', 'd1': '한정·기념', 'h1': '한정·기념', 'd2': '한정·기념',
        'c1': '고급', 'm3': '고급', 'r3': '고급', 'g4': '보급', 'c3': '보급', 'c2': '보급', 'wind2': '보급'}
ACQ = {'프리미엄 세트': {'won_set': 14900, 'won': 9900, 'note': '세트 = 옷 + 신발 배색 + 머리 소품, 정해진 값'},
       '희귀': {'won': 9900, 'or_reward': '목표·단계 보상(본기지가 정함)'}, '고급': {'sweat': '800~1200', 'won': 4400},
       '보급': {'sweat': '300~600'}}
EVENT = {'d1': '개인 최고 기록 갱신 기념(팔지 않음)', 'h1': '봄 벚꽃 주간 행사 완주(팔지 않음)', 'd2': '하프 거리 첫 완주(팔지 않음)'}
WAVE = {'h4': '출시(2월 겨울)', 's1': '출시(A9 crew 대신)', 'm4': '출시(야간 퇴근런)', 'm2': '3개월(3월)', 'h1': '3개월(3월)', 'g3': '3개월(4월)', 'r1': '3개월(4월)',
        'd3': '3개월(5월 대회 시즌)', 'd1': '3개월(5월)', 'h3': '나중(10월)'}
SEASON = {'h': {'h1': '봄', 'h3': '가을', 'h4': '겨울'}, 'g': '봄·가을', 'n': '사계절 밤', 'm': '사계절', 'c': '봄·여름', 'r': '봄·여름', 's': '봄·여름', 'd': '대회 시즌(봄·가을)'}
USE = {'m': '퇴근런·주말 한강', 'c': '주말 아침 러닝', 'r': '크루런·주말 공원', 'n': '퇴근 뒤 밤 러닝', 'g': '주말 산길·숲길', 's': '크루런·주말 공원', 'd': '대회 날·기록 노리는 날', 'h': '계절 행사'}
RISK = {'m2': '카드 크기(100px)에서 차콜 상의가 어둡게 뭉칠 수 있음 → 반바지 세이지를 밝게, 소매 패널선 굵게',
        'm4': '올블랙이라 카드 크기에서 뭉칠 수 있음 → 흰 티와 흰 밑창 대비를 지킬 것',
        'm1': '오트밀 모노톤이 작은 화면에서 맨살처럼 보일 수 있음(제미나이) → 한 단계 진한 오트, 신발·캡과 대비',
        'm3': '반바지가 몸에 붙어 보일 수 있음 → 기장 조금 늘리고 넉넉하게',
        'd3': '작은 runee 글자가 판마다 흔들릴 수 있음 → 글자는 덧그림이나 코드로 찍는 안도 검토',
        'h1': '분홍·흰 조합이 아이처럼 보일 수 있음(제미나이) → 분홍을 한 단계 차분하게',
        'g3': '아노락 후드·밑단 끈이 긴 머리와 겹치는지',
        'h4': '조거 긴 바지·비니가 긴 머리·마른 몸에서 어떻게 보이는지 아직 안 봄',
        'r3': '버킷햇은 머리 덧그림 320장(머리 소품 공장 필요)',
        'd1': '싱글렛 아래 흰 반팔이 빠지면 안 됨(어깨 덮기)'}
OUTLINE = {  # 소매, 아래 길이, 겹침, 후드·큰 깃, 넉넉함, 배색 면
 'h4': ['긴팔', '긴 조거', '패딩 조끼', '-', '보통', '아이보리/남색'], 's1': ['반팔(팔꿈치)', '무릎 위 반바지', '-', '-', '넉넉', '큰 물결 그래픽'],
 'm2': ['긴팔', '무릎 위 반바지', '-', '-', '몸에 맞음', '어깨 패널선'], 'm4': ['긴팔(열린 재킷)', '긴 조거', '재킷+흰 티', '선 깃', '보통', '검정/흰 티'],
 'g3': ['긴팔', '무릎 위 반바지', '-', '후드(내림)', '넉넉·긴 기장', '-'], 'd3': ['반팔', '무릎 위 반바지', '-', '-', '보통', '금빛 옆선'],
 'm1': ['반팔', '허벅지 중간 스플릿', '-', '-', '몸에 맞음', '파이핑'], 'r1': ['반팔', '허벅지 중간 스플릿', '-', '-', '보통', '링거 테두리'],
 'g2': ['긴팔', '무릎 위 반바지', '-', '하프집 깃', '넉넉', '가슴 주머니'], 'h3': ['긴팔', '무릎 위 반바지', '-', '쿼터집 깃', '보통', '어깨 요크'],
 'd1': ['반팔+싱글렛', '허벅지 중간 스플릿', '싱글렛+반팔', '-', '보통', '코랄/흰'], 'n4': ['긴팔(열린 셸)', '무릎 위 반바지', '셸+검정 티', '후드(내림)', '보통', '흰/검정'],
 'c1': ['반팔', '무릎 위 반바지', '-', '-', '보통', '라글란 라임 면'], 'm3': ['반팔', '허벅지 중간', '-', '-', '박시', '대비 스티치'],
 'h1': ['긴팔(열린 재킷)', '무릎 위 반바지', '재킷+흰 티', '선 깃', '보통', '꽃잎 무늬'], 'r3': ['반팔', '허벅지 중간', '-', '-', '보통', '가슴 갈매기 띠'],
 'g4': ['반팔', '무릎 위 반바지', '넥게이터', '-', '보통', '대비 깃·소매'], 'c3': ['반팔', '무릎 위 반바지', '-', '-', '보통', '형광 라글란'],
 'd2': ['반팔+팔토시', '무릎 위 반바지', '팔토시', '-', '보통', '옆 메시 면'], 'c2': ['반팔', '허벅지 중간 스플릿', '-', '-', '보통', '대각선 면'],
}
HEAD = ('cap', 'visor', 'sunglasses', 'headband', 'beanie', 'bucket hat', 'head torch', 'beanie')
BODY_ACC = ('gloves', 'neck gaiter', 'arm sleeves', 'calf sleeves', 'clip-on')
NOUN = r'(tee|top|jacket|shorts|pants|joggers|socks|shoes|cap|visor|sunglasses|headband|beanie|hat|band|vest|gilet|pullover|anorak|singlet|jersey|gloves|gaiter|light|sleeves|set|layer)\b'

def split(text):
    parts = re.split(r',\s+(?:and\s+)?', text)  # 쉼표로만 나눈다('coral and white' 같은 말은 그대로)
    out = []
    for p in parts:
        p = p.strip()
        if out and not re.search(NOUN, p): out[-1] += ', ' + p
        else: out.append(p)
    g, shoes, socks, acc = [], [], [], []
    for p in out:
        if 'socks' in p and 'shoes' not in p: socks.append(p)
        elif re.search(r'\bshoes\b', p): shoes.append(p)
        elif any(h in p for h in HEAD) and not re.search(r'\b(tee|jacket|shorts|pants|joggers|vest|top)\b', p): acc.append(p)
        elif any(b in p for b in BODY_ACC): acc.append(p)
        else: g.append(p)
    return ', '.join(g), '; '.join(shoes), '; '.join(socks), acc

def sample(k):
    a = np.array(Image.open(f'art/아이템기획/시안2/{k}.png').convert('RGB')).astype(int)
    H, W = a.shape[:2]
    def at(x, y):
        p = a[int(y * H) - 8:int(y * H) + 8, int(x * W) - 8:int(x * W) + 8].reshape(-1, 3)
        return '#%02x%02x%02x' % tuple(np.median(p, 0).astype(int))
    return {'top': at(0.50, 0.40), 'bottom': at(0.47, 0.58), 'shoes': at(0.68, 0.94)}

def acc_item(p):
    kind = next((h for h in HEAD if h in p), None) or next(b for b in BODY_ACC if b in p)
    grade = '머리 덧그림(320장, 안경 방식)' if kind in HEAD else '몸 덧그림(320장, 자세마다)'
    return {'en': p, 'kind': kind, 'grade': grade, 'line': '줄-소품.txt'}

made, lines = [], []
for i, k in enumerate(ORDER):
    if k == 'wind2':
        lines.append(f'wind2\t# A 모양 다른 옷 · 봄 바람막이(다시 그린 안: 넉넉한 긴 기장 + 흰·청록 면) · 47점 · 보급 · 명세는 기획 방 것(wind2.json) · 같은 점수: {TIE["wind2"]}')
        continue
    key, folder = SLUG[k]; name = s2.O[k][0]; t = s2.O[k][1]
    garment, shoes, socks, acc = split(t)
    garment = garment.replace('so the shoulders stay covered', 'with the white short sleeves showing at the shoulders')  # 금지어 'cover' 빼기
    tier = TIER[k]
    collar = k in ('m4', 'g2', 'g3', 'h3', 'n4')  # 선 깃·지퍼 깃·후드가 목을 덮는 것만(링거 깃 테두리·열린 재킷 속 티는 목이 보임)
    fam = k[0]
    season = SEASON[fam] if isinstance(SEASON[fam], str) else SEASON[fam].get(k, '계절')
    spec = dict(
        key=key, name=name, kind='모양 다른 옷', grade='A', status='기획(2차 시안)', priority=i + 1,
        wave=WAVE.get(k, '3개월' if tier in ('프리미엄 세트', '희귀', '한정·기념') else '나중'), season=season, use=USE[fam],
        silhouette=' / '.join(x for x in OUTLINE[k] if x != '-'),
        neck='collar' if collar else 'chin_line',
        neck_note={'collar': '재킷 방식: 깃·후드가 목을 덮는다. 머리 둘레를 색으로 지우고 인물 머리를 얹는다.',
                   'chin_line': '레이스 킷 방식: 목 피부가 보인다. 턱 아래 이음선(턱+얼굴폭 10%, ±8px 서서히), 판 피부색을 인물 목 Lab 가운데값으로 맞춘다.'}['collar' if collar else 'chin_line'],
        arms_smooth=True, arms_en=ARMS_SMOOTH,
        garment_en=garment + '; keep the socks and shoes',
        base_colors=sample(k),
        fit_round_en='the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight',
        fit_slim_en='the shoulder line and sleeve ends sit properly on the narrow frame',
        outfit=dict(note='한 벌 코디. 옷(A 몸 판)은 garment_en만 그리고, 신발·양말·소품은 아래 칸대로 따로 입힌다(신발 배색 C, 소품은 줄-소품.txt).',
                    shoes_en=shoes, shoes_grade='C 신발 배색(지금 신발 색 바꾸기와 같은 길)',
                    socks_en=socks, socks_grade='C 양말 색(칠하기 지도에 양말 칸이 없으면 먼저 만든다)',
                    accessories=[acc_item(p) for p in acc]),
        plates=40, composites=320, folder=f'art/전신/{folder}/', files='<인물>-<단계>-<stand|run>-' + key + '[-s|-mask|-cloth|-zone|-glasses].webp',
        unlock='누구나' if tier not in ('한정·기념',) else EVENT[k],
        acquire=ACQ.get(tier, {'reward': EVENT.get(k, '')}), tier=tier, score=SCORE[k],
        stats='없음(겉모습만, 원칙 5)', forbidden_words=FORBID, checks=COMMON_CHECK + [
            '윤곽 구별 시험: 기존 옷과 단색 그림자 110px로 세워 구별되는가, 6가지 특징 중 둘 이상이 기존 모든 옷과 다른가(art/아이템기획/도구/silhouette.py)',
            '코디 전체(옷+신발+소품)를 입힌 카드 크기 그림이 시안과 같은 인상인가'],
        reference=[f'art/아이템기획/시안2/{k}.png (2차 시안, 여성형 둥근 3단계 서기, 신발·소품 포함)',
                   f'art/아이템기획/시안2/{k}.src.txt (시안 지시문)'] +
                  ([f'art/아이템기획/시안2/{k}-s1.png, {k}-s5.png (1·5단계)'] if k in s2.STAGE_KEYS else []) +
                  ['design/A10-룩-순위표.md (점수·등급)', 'art/전신/도구/kit3.py (지시문 틀)'],
        risk=RISK.get(k, '없음(시안 기준)'),
        target_check='20대 후반~30대 생활 러너가 인스타·단톡방에 올려도 민망하지 않은 한 벌(두 평가에서 성인 러너로 읽힘)',
        outline=dict(zip(['소매', '아래 길이', '겹침', '후드·큰 깃', '넉넉함', '배색 면'], OUTLINE[k])),
    )
    path = OUT + key + '.json'
    if os.path.exists(path): print('있음, 건너뜀', path)
    else:
        json.dump(spec, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2); made.append(key)
    note = f' · 같은 점수: {TIE[k]}' if k in TIE else ''
    lines.append(f'{key}\t# A 모양 다른 옷 · {name} · {SCORE[k]}점 · {tier} · {spec["wave"]} · 시안 {k}{note}')

HEADER = """# 공장 줄: 모양 옷(A) 품질 순 (2026-11-25 디자인 방, 본기지 지시 "퀄리티 우선순위 순서대로")
# 한 줄에 키 하나, 위에서부터 만든다. "#"은 설명. 점수 = design/A10 합친 점수(제미나이 + 디자인 방, 100점).
# 같은 점수면 윤곽 구별 시험 통과 + 지금 옷 7벌과 안 겹치는 것을 먼저 둔다.
# 지금 옷 7벌(basic jacket race halfzip wind vest hoodie)은 이미 있어 넣지 않았다.
# A는 앱 크기 계획(design/A9 5장)이 정해지기 전에는 판 40장까지만 만들고 앱에 넣지 않는다(기획 방 줄-제안과 같음).
# 신발·양말·머리 소품은 줄-소품.txt. 명세의 outfit 칸에 한 벌 코디가 있다.
"""
TAILN = """
# ---- 빼거나 뒤로 보낸 것(만들지 않음, 다시 그린 뒤 판단) ----
# crew      : 웨이브 크루 티(wave-crew)가 대신함(57점 < 86점, 같은 크루 오버핏 자리)
# s3 메시 저지   : 큰 별 무늬 → 실제 브랜드 별 연상·유치(27점)
# c4 트리컬러    : 흰·빨·파 국기 배색 → 브랜드 연상(40점)
# s2 체커 크루   : 체커보드 → 특정 신발 브랜드 연상(47점). 체커를 빼고 다시 그리면 wind2 다음
# n1 그라파이트  : 카드 크기에서 어둡게 뭉침(44점)
# n2·night      : 작업복·방범대로 읽힘(26점)
# s4·h2·d4·layer : 원칙 13(성인으로 읽혀야)에 걸림 — 파스텔·원색·체육복 배색이 아이처럼 보임(26~40점)
# r2·r4·n3·g1·summer·rain·trail : 점수 낮음(34~50점) 또는 이미 기획 방 줄-제안에 있음(trail·rain·layer·night는 기획 방 줄-제안 참고)
"""
open('art/전신/공장/줄.txt', 'w', encoding='utf-8').write(HEADER + '\n'.join(lines) + '\n' + TAILN)
print('명세 새로 만듦', len(made), made)

# ---------- 소품·신발 줄 ----------
ACCS = [  # 키, 이름, 등급, 그림, 쓰는 코디, 값, 까닭
 ('cap-cream', '크림 러닝캡(작은 runee)', 'B 머리 덧그림(320장)', 'acc1', 'm1', '땀 400 / 세트 안', '제미나이 1순위, 캡 거래액 20배'),
 ('cap-black', '블랙 6패널 캡', 'B 머리 덧그림(320장, cap-cream 색 바꾸기)', 'acc1', 's1·m4·d3', '땀 400 / 세트 안', '상위 코디 3벌이 씀'),
 ('shoes-oat', '오트·브라운 신발', 'C 신발 배색', 'acc3', 'm1·m3', '땀 150', '제미나이 추천, 뉴트럴 코디 어디에나'),
 ('shoes-black-white', '블랙·흰 밑창 신발', 'C 신발 배색', 'm4', 'm4·s2·d3', '땀 150', '무채색 코디 필수(지금 검정 신발과 밑창만 다름)'),
 ('socks-crew-3', '크루 양말 3색(오트·세이지·버건디 줄)', 'C 양말 색(양말 칸 지도 필요)', 'acc2', 'm1·m2·r1', '땀 150', '양말 거래 10위 진입, 4등신일수록 효과 큼'),
 ('beanie-ivory', '아이보리 러닝 비니', 'B 머리 덧그림(320장)', 'h4', 'h4·g2', '땀 400 / 세트 안', '1위 코디의 소품, 겨울 출시'),
 ('beanie-black', '블랙 러닝 비니', 'B 머리 덧그림(beanie-ivory 색 바꾸기)', 'acc2', 'n3', '땀 400', '겨울 기본'),
 ('sunglasses-sport', '스포츠 선글라스', 'B 머리 덧그림(안경 방식)', 'acc1', 'm2·g3·d2', '땀 400 / 세트 안', '성인으로 읽히게 하는 효과(제미나이). 테 모양을 특정 제품과 다르게 바꿀 것'),
 ('shoes-cobalt-lime', '코발트·라임 신발', 'C 신발 배색', 'acc3', 'c1', '땀 150', '컬러 블로킹 포인트'),
 ('shoes-reflect-black', '블랙·반사 신발', 'C 신발 배색', 'acc3', 'n 계열', '땀 150', '야간 러닝(기획 방 shoes-reflect와 같은 자리면 하나로)'),
 ('shoes-coral-race', '코랄 레이스 신발', 'C 신발 배색', 'acc3', 'd1', '땀 150', '기획 방 shoes-coral과 같음 → 그 명세를 씀'),
 ('headband-terry', '테리 헤어밴드', 'B 머리 덧그림(320장)', 'acc1', 'r1·m3', '땀 300', '레트로 코디'),
 ('visor-lime', '라임 바이저', 'B 머리 덧그림(320장)', 'acc1', 'c1·d1(흰색)', '땀 300', '대회 날·여름'),
 ('gloves-navy', '얇은 러닝 장갑', 'B 몸 덧그림(손 위치가 자세마다 달라 320장)', 'acc2', 'h4·h3·n4', '땀 300', '겨울 코디. 손 덧그림 시범 먼저'),
 ('bucket-olive', '버킷햇', 'B 머리 덧그림(320장)', 'acc4', 'r3·g1', '땀 300', '고프코어. 아저씨처럼 보일 위험(제미나이)'),
 ('arm-sleeves-white', '쿨 팔토시', 'B 몸 덧그림(320장)', 'acc2', 'd2·summer', '땀 300', '한국 여름 러너 흔함'),
 ('calf-sleeves-navy', '카프 슬리브', 'B 몸 덧그림(320장)', 'acc4', 'd4', '땀 300', '대회 날. 우선 낮음'),
 ('neck-gaiter', '넥게이터', 'B 몸 덧그림(320장)', 'acc4', 'g4', '땀 300', '트레일. 우선 낮음'),
 ('headtorch', '헤드램프', 'B 머리 덧그림(320장)', 'acc4', 'n1', '땀 300', '도심 러닝엔 과하다는 평(제미나이). 맨 뒤'),
]
L = ['# 소품·신발 줄: 덧그림(B)·아이콘(C) 품질 순 (2026-11-25 디자인 방)',
     '# 순서 = 상위 코디에서 쓰는 횟수 + 제미나이 "돈 낼 만한 소품" + 트렌드(research/55: 캡·양말·선글라스).',
     '# 머리 소품은 안경처럼 320장 덧그림이 든다(design/A9 1-2). 머리 소품 공장 전에는 캡·비니 한 종씩 시범만.',
     '# 시안 그림: art/아이템기획/시안2/acc1~4.png, 판 art/아이템기획/시안판-2차-소품.png']
for i, (key, name, grade, pic, used, price, why) in enumerate(ACCS):
    L.append(f'{key}\t# {grade} · {name} · 쓰는 코디 {used} · {price} · {why}')
    path = OUT + key + '.json'
    if os.path.exists(path) or key == 'shoes-coral-race': continue
    gB = grade.startswith('B')
    d = dict(key=key, name=name, kind='머리 소품' if '머리' in grade else ('신발' if 'shoes' in key else ('양말' if 'socks' in key else '몸 소품')),
             grade=grade[0], status='기획(2차 시안)', priority=i + 1, wave='출시 시범' if i < 6 else '3개월',
             silhouette=name, images='서기·달리기 × 인물 수(320장 덧그림)' if gB else '아이콘 1~2장(큰 것 + -s) + 색 값',
             unlock='누구나', acquire={'sweat': price.split('/')[0].replace('땀', '').strip(), 'note': '세트 안에 들어가면 세트 값(design/A10)'},
             stats='없음(겉모습만)', forbidden_words=FORBID,
             checks=(['서기·달리기 모두 머리·손 같은 자리에 붙어 보이는가(32명 표본 12장 중 11장 이상)', '긴 머리·묶은 머리와 겹칠 때 머리카락이 소품을 뚫지 않는가',
                      '실제 브랜드 모양(고글 테 등)을 떠올리게 하지 않는가', '60~120px에서 무엇인지 읽히는가'] if gB else
                     ['폰 배율 3에서 아이콘이 무엇인지 읽히는가', '기존 같은 종류 아이콘과 결(선 굵기·명암)이 같은가', '코디 시안의 색과 같은가']),
             reference=[f'art/아이템기획/시안2/{pic}.png (2차 시안)', f'art/아이템기획/시안2/{pic}.src.txt'],
             used_in=used, why=why, target_check='요즘 2030 러너가 실제로 사는 소품(캡·양말·선글라스, research/55)')
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2); made.append(key)
open('art/전신/공장/줄-소품.txt', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('전체 새 명세', len(made))
