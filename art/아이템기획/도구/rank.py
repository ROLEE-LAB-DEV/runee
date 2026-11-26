# -*- coding: utf-8 -*-
# 전체 룩 순위 (2026-11-25 디자인 방): python art/아이템기획/도구/rank.py
#   제미나이 점수(로그/2차-제미나이-평가.md 표) + 디자인 방 점수(아래 ME) → 합친 점수(100점), 등급 제안
#   → art/아이템기획/순위판.png, art/아이템기획/로그/순위표.md (design/A10 표의 원본)
import re, importlib.util
from PIL import Image, ImageDraw, ImageFont
sp = importlib.util.spec_from_file_location('looks', 'art/아이템기획/도구/looks.py'); L = importlib.util.module_from_spec(sp); sp.loader.exec_module(L)
# 문항: 트렌디, 예쁨, 인증, 땀방울, 4,400원, 9,900원, 14,900원 (각 1~5)
ME = {
 'basic': '1212111', 'jacket': '2322211', 'race': '2222111', 'halfzip': '2322211', 'wind': '2323211', 'vest': '3333221', 'hoodie': '3333221',
 'layer': '2222111', 'night': '2222111', 'crew': '4333221', 'trail': '3333222', 'rain': '3323221', 'summer': '3323211', 'wind2': '3333221',
 'm1': '5444433', 'm2': '4444333', 'm3': '4434322', 'm4': '4444333',
 'c1': '4444322', 'c2': '3333221', 'c3': '3333222', 'c4': '3333221',
 'r1': '5454433', 'r2': '3333222', 'r3': '4444332', 'r4': '3333221',
 'n1': '3233221', 'n2': '2222111', 'n3': '3222211', 'n4': '4444333',
 'g1': '3333222', 'g2': '4444333', 'g3': '5444333', 'g4': '4333222',
 's1': '5455443', 's2': '3333221', 's3': '2222111', 's4': '3333221',
 'd1': '4444333', 'd2': '3333222', 'd3': '4544433', 'd4': '3333221',
 'h1': '4444332', 'h2': '3333221', 'h3': '4444333', 'h4': '5555444',
}
GEM = {}
for line in open('art/아이템기획/로그/2차-제미나이-평가.md', encoding='utf-8'):
    m = re.match(r'\|\s*([a-z0-9]+)\s*\|' + r'\s*(\d)\s*\|' * 7, line)
    if m: GEM[m.group(1)] = [int(x) for x in m.groups()[1:]]

# 지금 옷은 앱에 정한 얻는 법을 그대로 둔다(바꾸자는 제안은 A10 본문에)
NOW = {'basic': '시작 옷', 'jacket': '처음 설정 선물', 'race': '4단계 첫 달성', 'halfzip': '첫 주간 목표',
       'wind': '땀 600 / 9,900원', 'vest': '주간 목표 4번', 'hoodie': '땀 600 / 9,900원'}
# 이야기가 붙어 팔지 않는 편이 나은 것(한정·기념)
EVENT = {'d1': '개인 최고 기록 갱신 기념', 'h1': '봄 벚꽃 주간 행사 완주', 'layer': '겨울 행사', 'trail': '15km 첫 달성', 'd2': '하프 거리 첫 완주(21.1km 누적 한 번)'}
# 다시 그리기 전에는 팔지 않는 것(제미나이·디자인 방 공통 지적)
REDO = {'s3': '큰 별이 유치·실제 브랜드 별 연상', 'n2': '작업복·안전요원으로 읽힘', 'night': '방범대 느낌(1차 시안)', 'layer': '체육복 배색'}

def tier(score, k):
    if k in NOW: return {'basic': '기본', 'jacket': '기본'}.get(k, '보급' if score < 55 else '고급')
    if k in REDO and k not in EVENT: return '보류'
    if k in EVENT: return '한정·기념'
    if score >= 78: return '프리미엄 세트'
    if score >= 68: return '희귀'
    if score >= 56: return '고급'
    if score >= 46: return '보급'
    return '보류'
PRICE = {'기본': '무료', '보급': '땀 300~600', '고급': '땀 800~1,200 또는 4,400원', '희귀': '9,900원 또는 목표·단계 보상',
         '프리미엄 세트': '14,900원(옷+신발+소품), 낱개 9,900원', '한정·기념': '팔지 않음', '보류': '다시 그린 뒤 판단'}

HEAD = ['cap', 'visor', 'sunglasses', 'headband', 'beanie', 'bucket hat', 'head torch']
def extra(k):
    if k not in L.s2.O: return '', ''
    t = L.s2.O[k][1]
    head = [h for h in HEAD if h in t]
    KO = {'cap': '캡', 'visor': '바이저', 'sunglasses': '선글라스', 'headband': '헤어밴드', 'beanie': '비니', 'bucket hat': '버킷햇', 'head torch': '헤드램프'}
    return ('머리 ' + '·'.join(KO[h] for h in head)) if head else '', '신발 배색 C'
LAUNCH = {'h4': '출시 판(2월 겨울)', 's1': '출시 판(crew 대신)', 'm4': '출시 판(야간 퇴근런)'}
SEASON_LATER = {'h3': '나중(10월 가을)', 'h2': '나중(다시 그려 7월)'}
def phase(r):
    k = r['k']
    if k in NOW: return '출시 판(있음)'
    if k in LAUNCH: return LAUNCH[k]
    if k in SEASON_LATER: return SEASON_LATER[k]
    if r['tier'] in ('프리미엄 세트', '희귀', '한정·기념'): return '3개월'
    if r['tier'] == '고급': return '3개월 뒤 반쯤'
    return '나중' if r['tier'] == '보급' else '나중·다시 그리기'
rows = []
for k, name, path, grp in L.LOOKS:
    me = [int(c) for c in ME[k]]; g = GEM.get(k)
    tot_me = sum(me); tot_g = sum(g) if g else None
    score = round((tot_me + (tot_g if g else tot_me)) / 2 / 35 * 100)
    gap = (tot_me - tot_g) if g else 0
    rows.append(dict(k=k, name=name, path=path, grp=grp, me=tot_me, gem=tot_g, score=score, gap=gap, tier=tier(score, k)))
rows.sort(key=lambda r: -r['score'])
for i, r in enumerate(rows): r['rank'] = i + 1

with open('art/아이템기획/로그/순위표.md', 'w', encoding='utf-8') as f:
    f.write('| 순위 | 키 | 이름 | 묶음 | 방 | 제미 | 합친 점수 | 등급 제안 | 값·얻는 법 | 그림 등급 | 앱 용량(추정) | 시기 |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n')
    for r in rows:
        how = NOW.get(r['k'], EVENT.get(r['k'], PRICE[r['tier']])) if r['tier'] != '보류' else '보류: ' + REDO.get(r['k'], '점수 낮음')
        hd, sh = extra(r['k'])
        if r['k'] in NOW: grade, size = 'A(있음)', '있음'
        else:
            grade = 'A' + (f' + {hd}(320장 덧그림)' if hd else '') + (f' + {sh}' if sh else '')
            size = 'A 4~19MB' + (' + 머리 2~4MB' if hd else '')
        f.write(f"| {r['rank']} | {r['k']} | {r['name']} | {r['grp'].replace('2차 ', '')} | {r['me']} | {r['gem']} | {r['score']} | {r['tier']} | {how} | {grade} | {size} | {phase(r)} |\n")
    big = [r for r in rows if abs(r['gap']) >= 8]
    f.write('\n크게 갈린 것(합계 8점 이상 차이): ' + ', '.join(f"{r['k']}({r['me']}:{r['gem']})" for r in big) + '\n')
print(open('art/아이템기획/로그/순위표.md', encoding='utf-8').read())

# 순위판: 등급별 한 줄
ORDER = ['프리미엄 세트', '희귀', '한정·기념', '고급', '보급', '기본', '보류']
COL = {'프리미엄 세트': '#7a4fd0', '희귀': '#2a6fd6', '한정·기념': '#c2702a', '고급': '#2f9a6a', '보급': '#6b7a88', '기본': '#999', '보류': '#c0392b'}
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 18); F2 = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 15)
FT = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 34); FH = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 24)
CW, IH, LW = 138, 250, 250
maxn = max(sum(1 for r in rows if r['tier'] == t) for t in ORDER)
W = LW + 30 + maxn * CW; RH = IH + 70
H = 100 + len(ORDER) * (RH + 14)
bd = Image.new('RGB', (W, H), '#f5f3ee'); d = ImageDraw.Draw(bd)
d.text((30, 26), 'runee 전체 룩 순위판 (11-25) · 지금 옷 7 + A9 시안 7 + 2차 32 · 숫자 = 합친 점수(100)', font=FT, fill='#222')
y = 90
for t in ORDER:
    items = [r for r in rows if r['tier'] == t]
    d.rounded_rectangle((20, y, W - 20, y + RH), 14, fill='#ffffff', outline=COL[t], width=3)
    d.text((36, y + 20), t, font=FH, fill=COL[t])
    d.multiline_text((36, y + 60), PRICE[t].replace(' 또는 ', '\n또는 ').replace(', ', '\n'), font=F2, fill='#555', spacing=4)
    for i, r in enumerate(items):
        x = LW + 10 + i * CW
        im = L.load(r['path']); s = IH / im.height; im = im.resize((int(im.width * s), IH), Image.LANCZOS)
        bd.paste(im, (x + (CW - im.width) // 2, y + 6), im)
        d.text((x + 4, y + IH + 10), f"{r['k']} {r['score']}", font=F, fill='#c03' if r['grp'].startswith('2차') else '#333')
        d.text((x + 4, y + IH + 36), r['name'][:9], font=F2, fill='#333')
    y += RH + 14
bd.save('art/아이템기획/순위판.png', optimize=True); print(bd.size)
