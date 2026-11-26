# -*- coding: utf-8 -*-
# 아이템 공장 명세 초안 만들기 (2026-11-24 기획 방): python art/아이템기획/도구/specs.py
#   → art/전신/공장/명세/<키>.json (A·B·C 아이템마다 하나), art/전신/공장/명세/줄-제안.txt (우선순위 순)
#   기준 문서: design/A9-아이템공장-기획안.md. 이 표를 고치면 다시 돌린다(그림 방이 꼴을 정하면 이 스크립트의 칸 이름을 맞춘다).
import json, os
OUT = 'art/전신/공장/명세/'
os.makedirs(OUT, exist_ok=True)

FORBID = ['가리기', '커버', '보정', '날씬해 보이는', '체형 보완', '섹시', '노출', '몸매', 'slimming', 'cover-up', 'sexy', 'flattering',
          '근육', 'muscle', 'abs', 'toned', '땀', 'sweat', 'wet', 'shiny', 'gloss', 'see-through', 'mesh see-through',
          '실제 브랜드 이름·로고·대표 배색', '작품·회사 이름', 'kid', 'child', 'cute little']
COMMON_CHECK = [
    '같은 단계 기본 옷보다 몸 폭이 줄거나 늘지 않았는가(판 대 원본 폭 비 0.95~1.05)',
    '성인으로 읽히는가(4등신이라도 어린이 옷·교복처럼 보이지 않는가)',
    '1단계 둥근 몸도 정이 가는가, 놀림감처럼 보이지 않는가',
    '팔이 매끈한 원통형인가(삼각근 선·알통·핏줄 없음, 5단계 둥근 몸 달리기 포함)',
    '목 이음새: 틈·색 끊김·옛 티셔츠 회색 조각이 0건인가(1:1 확대)',
    '높은 깃·후드 × 긴 머리: 머리카락 끝이 깃에 잘리거나 깃이 머리를 뚫지 않는가',
    '60~120px(대결·인증 카드 크기)에서 기존 옷과 윤곽만으로 구별되는가',
    '로고·글자·숫자·광택·비침·젖은 표현이 없는가',
    '타이츠·하프 타이츠: 사타구니·허벅지 윤곽이 도드라지지 않는가(반바지 겹침이나 상의 밑단으로 덮이는지)',
    '특정 브랜드를 떠올리게 하는 배색·무늬(가슴 사각 패치, 노란 셸 + 검정 지퍼 등)가 없는가',
]
ARMS_SMOOTH = 'smooth plain cylindrical arms, no muscle outline, no biceps bulge, same thickness as the source'

def A(key, name, folder, status, prio, wave, season, use, silhouette, neck, garment_en, colors, unlock, acquire, risk, target):
    return dict(key=key, name=name, kind='모양 다른 옷', grade='A', status=status, priority=prio, wave=wave,
                season=season, use=use, silhouette=silhouette,
                neck=neck, neck_note={'collar': '재킷 방식: 깃·후드가 목을 덮는다. 머리 둘레를 색으로 지우고 인물 머리를 얹는다.',
                                      'chin_line': '레이스 킷 방식: 목 피부가 보인다. 턱 아래 이음선(턱+얼굴폭 10%, ±8px 서서히), 판 피부색을 인물 목 Lab 가운데값으로 맞춘다.'}[neck],
                arms_smooth=True, arms_en=ARMS_SMOOTH,
                garment_en=garment_en, base_colors=colors,
                fit_round_en='the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight',
                fit_slim_en='the shoulder line and sleeve ends sit properly on the narrow frame',
                plates=40, composites=320, folder=f'art/전신/{folder}/', files='<인물>-<단계>-<stand|run>-' + key + '[-s|-mask|-cloth|-zone|-glasses].webp',
                unlock=unlock, acquire=acquire, stats='없음(겉모습만, 원칙 5)',
                forbidden_words=FORBID, checks=COMMON_CHECK,
                reference=['art/아이템기획/시안/' + key + '.png (기획 시안, 여성형 둥근 3단계 서기)',
                           'art/전신/도구/kit3.py (지시문 틀)', 'briefs/그림-레이스킷-하프집-결과.md (팔 다시 그림·용량 안 A)'],
                risk=risk, target_check=target)

def B(key, name, kind, prio, wave, desc, images, unlock, acquire, risk, target, extra=None):
    d = dict(key=key, name=name, kind=kind, grade='B', status='기획', priority=prio, wave=wave, silhouette=desc,
             images=images, unlock=unlock, acquire=acquire, stats='없음(겉모습만)', forbidden_words=FORBID,
             checks=['서기·달리기 두 장이 가슴 같은 자리에 붙어 보이는가(32명 표본 12장 중 11장 이상)', '글자·숫자는 코드로 찍고 그림에 넣지 않았는가', '60~120px에서 무엇인지 읽히는가'],
             reference=['app/assets/badges/ (기존 패치·번호표 결)'], risk=risk, target_check=target)
    if extra: d.update(extra)
    return d

def C(key, name, kind, prio, wave, desc, unlock, acquire, target, extra=None):
    d = dict(key=key, name=name, kind=kind, grade='C', status='기획', priority=prio, wave=wave, silhouette=desc,
             images='아이콘 1~2장(큰 것 + -s)', unlock=unlock, acquire=acquire, stats='없음(겉모습만)' if kind != '배지·메달' else '엔진 규칙대로(본기지)',
             forbidden_words=FORBID, checks=['폰 배율 3에서 아이콘이 무엇인지 읽히는가', '기존 같은 종류 아이콘과 결(선 굵기·명암)이 같은가'],
             target_check=target)
    if extra: d.update(extra)
    return d

ITEMS = [
 # ---------- A: 모양 다른 옷 ----------
 A('wind', '봄 바람막이', '바람막이', '그림 방 마무리 중', 1, '출시', '봄·가을', '퇴근런·바람 부는 날',
   '얇고 여유 있는 바람막이, 지퍼 반쯤 연 깃, 후드는 등 뒤로 내림, 소매 끝 조임 + 반바지', 'collar',
   '(art/전신/도구/kit3.py 의 wind 글 그대로)', {'top': '#1f8a96', 'inner': '#1d2740', 'bottom': '#111111'},
   '누구나', {'sweat': 600, 'won': 9900}, '없음(검증된 재킷 방식)', '바람 부는 날 한 겹 더, 퇴근런 차림 그대로'),
 A('wind2', '봄 바람막이(다르게 만든 안)', '바람막이', '결정 대기(사용자)', 1, '출시', '봄·가을', '퇴근런·바람 부는 날',
   '넉넉하고 긴 기장(엉덩이 아래)의 바람막이, 가슴 위는 흰 색 면·아래는 청록(큰 두 색 면 나누기), 후드 등 뒤 + 반바지. 재킷과 넉넉함·배색 면 둘이 다름', 'collar',
   ('a roomy, loose running windbreaker with a longer hem that falls below the hips, with a bold two-tone colour block: the upper chest, shoulders and upper sleeves in off-white and everything below a straight horizontal line across the chest in teal blue (peacock blue), '
    'the front zipper pulled down a little so the stand-up collar opens slightly over a dark navy inner tee (no bare chest), the hood folded down flat on the upper back behind the collar, '
    'long sleeves with soft elastic cuffs gathered at the wrists, matte opaque nylon-like fabric with a few soft loose folds, '
    'and black running shorts at mid-thigh length; keep the socks and shoes'),
   {'upper': '#f2efe8', 'lower': '#1f8a96', 'inner': '#1d2740', 'bottom': '#111111'},
   '누구나', {'sweat': 600, 'won': 9900}, '판 40장 다시 그림(약 2시간, 0원). 흰 면은 칠하기 지도에서 탁해지지 않는지 시험', '봄 인증에서 한눈에 "새 옷"으로 보이는 큰 색 면'),
 A('vest', '러닝 베스트 겹쳐 입기', '베스트', '그림 방 마무리 중', 2, '출시', '봄·가을', '주말 아침·쌀쌀한 날',
   '반팔 위 가벼운 러닝 조끼(앞 주머니 둘, 반사 띠 하나), 두 겹 배색 + 반바지', 'chin_line',
   '(art/전신/도구/kit3.py 의 vest 글 그대로)', {'tee': '#1d2740', 'vest': '#b7a6e0', 'bottom': '#111111'},
   '누구나', {'reward': '주간 목표를 4번 채우면 받음(정해서 줌)'}, '맨팔(팔 결) — 레이스 킷 팔 규칙 적용', '조끼 하나로 계절 느낌이 바뀌는 생활 러너 차림'),
 A('hoodie', '러닝 후디', '후디', '그림 방 마무리 중', 1, '출시', '겨울', '겨울 새벽·밤',
   '얇은 기능성 후드티(후드 내림, 캥거루 주머니) + 긴 타이츠', 'collar',
   '(art/전신/도구/kit3.py 의 hoodie 글 그대로)', {'top': '#5a2a55', 'bottom': '#111111'},
   '누구나', {'sweat': 600, 'won': 9900}, '후드 × 긴 머리 겹침', '2월 출시 첫 화면에 계절이 맞는 옷'),
 A('layer', '겨울 레이어드', '레이어드', '기획', 3, '3개월(2월)', '겨울~이른 봄', '퇴근런·한강 밤바람',
   '긴팔 위에 겹쳐 입은 밝은 반팔 티 + 긴 타이츠 위에 겹쳐 입은 반바지(위아래 모두 두 겹, 한국 생활 러너의 흔한 겨울 차림)', 'chin_line',
   ('two clearly visible layers on top: a slightly loose short-sleeve crew-neck running tee in warm mustard yellow worn OVER a fitted long-sleeve base layer in deep forest green '
    '(the green long sleeves come out of the yellow short sleeves down to the wrists, the green neckline shows just inside the yellow neckline), '
    'and black full-length running tights with loose charcoal grey running shorts worn OVER the tights (the shorts end at mid-thigh, the tights continue down to the ankles); keep the socks and shoes'),
   {'tee': '#d9a531', 'base': '#2f5a43', 'shorts': '#4a4d52', 'tights': '#111111'},
   '누구나', {'event': '2월 겨울 행사: 기간 안에 3번 달리면 받음', 'after_event': {'sweat': 600, 'won': 9900}},
   '맨목(턱 아래 이음) + 하의 두 겹이 달리기 자세에서 섞이지 않는지', '"타이츠 위 반바지"는 실제 퇴근런에서 가장 흔한 겨울 차림이라 알아본다'),
 A('night', '야간 반사 러닝', '야간반사', '기획', 4, '3개월(3월)', '사계절(밤)', '퇴근런(어두운 길)',
   '굵은 라임 반사 줄 반팔 + 러닝 허리 벨트(휴대폰 주머니) + 옆선 반사 넉넉한 조거 팬츠(반팔 + 넉넉한 긴 바지는 이 옷뿐)', 'chin_line',
   ('a short-sleeve crew-neck running tee in dark charcoal with a wide matte lime-yellow reflective band around each sleeve end and two wide matte lime-yellow reflective chevron stripes across the chest and back, '
    'a slim black running waist belt with a small flat phone pocket worn at the hips over the top (flat, not tight, it does not squeeze the belly), '
    'and loose tapered black running jogger pants with elastic ankle cuffs (relaxed, not tight) and a wide reflective stripe down the outer side of each leg; keep the socks and shoes'),
   {'top': '#2e3036', 'reflect': '#d6f25a', 'belt': '#111111', 'pants': '#111111'},
   '누구나', {'sweat': 600, 'won': 9900},
   '어두운 옷이라 60px에서 윤곽이 묻힐 수 있음(반사 줄이 구별 신호), 벨트가 둥근 배를 조이지 않게', '"퇴근하고 밤에 뛰는 나"가 바로 보이는 옷'),
 A('crew', '오버핏 크루 티', '크루티', '기획', 5, '3개월(4월)', '봄·여름', '크루런·주말 공원',
   '어깨가 떨어진 넉넉한 반팔(팔꿈치 길이) + 무릎 위 넉넉한 러닝 반바지', 'chin_line',
   ('an oversized relaxed short-sleeve running tee in warm off-white with dropped shoulders and wide sleeves that reach the elbows, the hem falls to the upper thigh, '
    'plain fabric with a thin sage green line around the sleeve ends and the neckline only (no chest patch, no block, no text, no logo), '
    'and loose olive green running shorts that end just above the knees; keep the socks and shoes'),
   {'top': '#f2eee4', 'trim': '#9db39a', 'bottom': '#5b6b3f'},
   '누구나', {'sweat': 600, 'won': 9900},
   '흰 옷은 칠하기 지도에서 명암이 탁해질 수 있음(밝은 바탕 칠하기 시험 필요), 넉넉한 옷이 어린이 옷처럼 보일 위험', '2030 러닝크루 단체 사진 느낌, 동네 공원에서 그대로 입고 다닐 옷'),
 A('trail', '트레일 물병 조끼', '트레일', '기획', 6, '3개월(4월 말)', '봄·가을', '주말 장거리·산길',
   '반집업 긴팔 + 물병 두 개 꽂힌 얇은 하이드레이션 조끼 + 트레일 반바지', 'collar',
   ('a long-sleeve quarter-zip trail running shirt in rust orange with a short stand-up collar around the neck, '
    'over it a slim black hydration running vest with thin side straps and two small soft water flasks tucked in pockets at the lower ribs (the vest lies flat on the body, plain black with no white marks or logos), '
    'and charcoal trail running shorts at mid-thigh length; keep the socks and shoes'),
   {'top': '#c0582c', 'vest': '#1a1a1a', 'flask': '#9fd3e8', 'bottom': '#3a3c40'},
   '3단계 이상 열림', {'reward': '한 번에 15km 이상 처음 달리면 받음', 'or': {'sweat': 800}},
   '조끼 끈이 가슴 윤곽을 강조하지 않게(물병은 갈비뼈 아래), 기존 러닝 베스트와 이름 혼동', '주말 장거리를 뛰는 사람이 "나도 언젠가" 하는 옷'),
 A('compress', '레이스 반팔 세트', '레이스반팔', '보류(시범 6장 뒤)', 9, '나중', '봄~여름 대회', '대회·기록 도전',
   '몸에 맞는(달라붙지 않는) 낮은 모크넥 반팔 + 무릎 위 하프 타이츠. 레이스 핏 2호', 'chin_line',
   ('a fitted but not skin-tight short-sleeve race top with a low mock neck in white with navy side panels and a thin navy line on the sleeves, '
    'and navy half tights that end just above the knees; keep the socks and shoes'),
   {'top': '#f4f5f7', 'panel': '#1d2c5a', 'bottom': '#1d2c5a'},
   '4단계 이상 열림(레이스 핏)', {'sweat': 600, 'won': 9900, 'note': '4단계를 연 사람만 살 수 있음'},
   '몸에 맞는 옷이 윤곽을 강조하지 않게("fitted but not skin-tight"), 낮은 모크넥 목 이음', '대회 날 아침의 깔끔한 차림, 레이스 킷 다음 단계'),
 A('summer', '여름 쿨 팔토시 세트', '여름', '기획', 8, '3개월(6월 초)', '한여름', '햇볕 강한 날 낮·저녁',
   '넉넉한 얇은 반팔 + 손목까지 오는 쿨 팔토시(다른 색) + 짧은 밝은 반바지. 한국 러너의 여름 차림', 'chin_line',
   ('a loose, light short-sleeve running tee in soft sky blue with a slightly wide neckline-free crew neck and a straight hem at the hips, '
    'thin white cooling arm sleeves that run from just under the tee sleeves down to the wrists (matte, opaque, not tight, the tee sleeves stay over the top of the arm sleeves), '
    'and short light sand-beige running shorts at mid-thigh length; keep the socks and shoes'),
   {'tee': '#9cc7e8', 'arm_sleeves': '#f4f4f2', 'bottom': '#d8c9a8'},
   '누구나', {'sweat': 600, 'won': 9900},
   '팔토시가 피부처럼 보이면 안 됨(흰색·옷감 질감), 밝은 옷이라 칠하기 시험', '여름 한강에서 실제로 가장 많이 보이는 차림'),
 A('rain', '레인 셸', '레인셸', '기획', 7, '3개월(5월 말)', '장마·비 예보', '비 오는 날',
   '넉넉하고 짧은 방수 셸(허리 길이, 어깨에 어두운 색 면, 지퍼 끝까지, 후드 내림) + 하프 타이츠, 차분한 올리브(노랑은 유아 우비·특정 브랜드 연상이라 뺌)', 'collar',
   ('a roomy, boxy, short rain shell running jacket in muted olive khaki whose straight hem stops at the waist (it does NOT cover the hips), with a wide dark slate grey shoulder yoke panel across the shoulders and upper chest, '
    'zipped all the way up to a soft stand collar around the neck, the hood folded down flat behind the collar, one large zipped chest pocket, elastic cuffs, matte opaque coated fabric with no shine, '
    'and black half tights that end just above the knees; keep the socks and shoes'),
   {'top': '#7d7f52', 'yoke': '#3d4650', 'bottom': '#111111'},
   '누구나', {'sweat': 600, 'won': 9900},
   '바람막이와 윤곽이 가까움(짧은 기장·노랑·큰 주머니로 구별), 광택 금지', '비 오는 날 뛴 기록을 남길 때 "오늘 비 왔다"가 옷으로 보임'),

 # ---------- B: 덧그림 2~4장 ----------
 B('bib-sunrise', '해맞이 번호표', '가슴 패치', 2, '시험(1월)', '해 뜨는 그림이 들어간 행사 번호표(번호는 코드로 찍음)', '서기·달리기 2장',
   '누구나', {'event': '해맞이 첫 달리기(1월 1~3일) 한 번 달리면'}, '비공개 시험 기간이라 시험 참가자만 받음', '새해 첫 달리기 인증은 실제로 많이 올리는 장면'),
 B('bib-cherry', '벚꽃 완주 번호표', '가슴 패치', 5, '3개월(4월)', '벚꽃 무늬 행사 번호표', '서기·달리기 2장',
   '누구나', {'event': '벚꽃 완주(4월 2주) 정한 거리 완주'}, '없음', '벚꽃 시즌 인증 사진의 주인공 소품'),
 B('bib-grandprix', '그랑프리 번호표', '가슴 패치', 6, '3개월(3월)', '월간 그랑프리 참가 번호표(달마다 색만 바꿈)', '서기·달리기 2장',
   '누구나', {'event': '월간 그랑프리 5km·10km 기록 제출'}, '기록 대회 보상은 게임 안 겉모습만(원칙 6)', '기록 대회에 나갔다는 표시'),
 B('patch-full', '풀코스 완주 패치', '가슴 패치', 4, '출시', '42.195 완주 기념 패치', '서기·달리기 2장',
   '누구나', {'reward': '한 번에 42.195km 이상 달린 기록'}, '없음', '드물지만 받으면 꼭 자랑하는 것'),
 B('patch-cherry', '벚꽃 패치', '가슴 패치', 5, '3개월(4월)', '작은 벚꽃 원형 패치', '서기·달리기 2장',
   '누구나', {'sweat': 150, 'note': '4월 한정 판매'}, '없음', '시즌 한정이지만 돈 없이 땀방울로'),
 B('patch-night', '퇴근런 크루 패치', '가슴 패치', 4, '출시', '초승달과 가로등 원형 패치', '서기·달리기 2장',
   '누구나', {'sweat': 150}, '없음', '"퇴근런"을 말 대신 패치로'),
 B('pet-harness-reflect', '펫 반사 하네스', '펫 꾸미기', 6, '3개월(3월)', '반사 띠 하네스(야간 반사 옷과 짝)', '펫 품종 수 × 서기·달리기',
   '펫 있음', {'sweat': 150}, '품종마다 그림이 늘어남(품종 수 확인 필요)', '밤에 반려견과 같이 뛰는 사람'),

 # ---------- C: 아이콘 1~2장 ----------
 C('tint-jacket-sky', '재킷 · 맑은 하늘', '배색', 3, '출시', '재킷 하늘색 배색', '재킷 가짐', {'sweat': 300, 'won': 4400}, '첫날 받은 재킷을 내 색으로'),
 C('tint-jacket-black', '재킷 · 먹색', '배색', 3, '출시', '재킷 먹색 배색', '재킷 가짐', {'sweat': 300, 'won': 4400}, '출근복 같은 무채색 선호'),
 C('tint-wind-coral', '바람막이 · 산호', '배색', 4, '출시', '바람막이 산호색', '바람막이 가짐', {'sweat': 300, 'won': 4400}, '봄 인증 사진에서 튀는 색'),
 C('tint-hoodie-oat', '후디 · 오트밀', '배색', 4, '출시', '후디 오트밀색', '후디 가짐', {'sweat': 300, 'won': 4400}, '겨울 무드 색'),
 C('tint-halfzip-navy', '하프집 · 남색', '배색', 5, '출시', '하프집 남색', '하프집 가짐', {'sweat': 300, 'won': 4400}, '무난한 색을 원하는 사람'),
 C('tint-race-gold', '레이스 킷 · 5단계 기념색', '배색', 3, '출시', '레이스 킷 한정 배색(흰 바탕 + 금빛 선)', '5단계 첫 달성', {'reward': '5단계 첫 달성 때 받음, 팔지 않음'}, '오래 달린 사람만 가진 색(research/52 4장)'),
 C('shoes-coral', '산호 신발', '신발', 4, '출시', '신발 산호색', '누구나', {'sweat': 150}, '봄 옷과 맞추기'),
 C('shoes-reflect', '반사 회색 신발', '신발', 5, '3개월(3월)', '반사 느낌 밝은 회색(광택 없이)', '누구나', {'sweat': 150}, '야간 반사 옷과 짝'),
 C('frame-sunrise', '인증 카드 테두리 · 해맞이', '인증 틀', 2, '시험(1월)', '새해 해맞이 테두리', '누구나', {'event': '해맞이 첫 달리기'}, '새해 첫 인증'),
 C('frame-route', '인증 카드 · 길 중심', '인증 틀', 3, '출시', '캐릭터를 작게, 오늘 길을 크게 보여 주는 틀(코드로 그림, research/52 4장)', '누구나', {'sweat': 100}, '얼굴보다 길을 자랑하고 싶은 사람'),
 C('frame-rain', '인증 카드 테두리 · 빗길', '인증 틀', 6, '3개월(5월)', '빗방울 테두리', '누구나', {'sweat': 100, 'won': 1200}, '비 온 날 기록'),
 C('map-cherry', '훈련 지도 · 벚꽃길', '지도 테마', 5, '3개월(4월)', '분홍 꽃잎 지도 테마', '누구나', {'sweat': 200, 'won': 2200}, '4월 강변길'),
 C('map-rain', '훈련 지도 · 비 오는 날', '지도 테마', 6, '3개월(5월)', '젖은 아스팔트 색 지도 테마', '누구나', {'sweat': 200, 'won': 2200}, '장마철'),
 C('pet-collar-mint', '펫 민트 목줄', '펫 꾸미기', 5, '출시', '목줄 민트색(칠하기)', '펫 있음', {'sweat': 100}, '반려동물 사진 찍는 사람'),
 C('badge-commute-10', '퇴근런 배지', '배지·메달', 4, '출시', '저녁 7시 뒤 달린 날 10번(숨은 배지, 지시 아님)', '달려서', {'reward': '숨은 배지'}, '"퇴근런"을 내가 쌓은 기록으로'),
 C('medal-sunrise', '해맞이 메달', '배지·메달', 2, '시험(1월)', '해맞이 첫 달리기 완주 메달', '달려서', {'event': '1월 1~3일 한 번 달리기'}, '새해 첫 달리기 기념'),
 C('medal-cherry', '벚꽃 완주 메달', '배지·메달', 5, '3개월(4월)', '벚꽃 완주 메달', '달려서', {'event': '벚꽃 완주'}, '봄 행사 기념'),
]

OUTLINE = {  # 소매, 아래 길이, 겹침, 후드·큰 깃, 넉넉함, 배색 면 (design/A9 3-4)
 'wind':  ['긴팔', '반바지', '-', '깃(후드는 등 뒤라 안 보임)', '약간', '-'],
 'wind2': ['긴팔', '반바지', '-', '깃', '넉넉·긴 기장', '흰/청록 두 면'],
 'vest':  ['반팔', '반바지', '조끼', '-', '보통', '두 겹 배색'],
 'hoodie':['긴팔', '긴 타이츠', '-', '후드', '넉넉', '-'],
 'layer': ['긴팔(반팔 겹침)', '긴 타이츠(반바지 겹침)', '위아래 두 겹', '-', '보통', '노랑/초록'],
 'night': ['반팔', '넉넉한 긴 바지', '벨트', '-', '하의 넉넉', '라임 반사 줄·갈매기 무늬'],
 'crew':  ['반팔(팔꿈치)', '무릎 위 넓은 반바지', '-', '-', '넉넉', '소매·목 가는 선'],
 'trail': ['긴팔', '반바지', '물병 조끼', '짧은 깃', '보통', '주황/검정'],
 'compress':['반팔', '하프 타이츠', '-', '-', '몸에 맞음', '옆 남색 면'],
 'rain':  ['긴팔', '하프 타이츠', '-', '깃', '넉넉·짧은 기장', '어깨 회색 면'],
 'summer':['반팔 + 흰 팔토시', '짧은 반바지', '팔토시 겹침', '-', '넉넉', '하늘/흰/모래'],
}
for it in ITEMS:
    if it['key'] in OUTLINE:
        it['outline'] = dict(zip(['소매', '아래 길이', '겹침', '후드·큰 깃', '넉넉함', '배색 면'], OUTLINE[it['key']]))
        it['checks'] = it['checks'] + ['윤곽 구별 시험: 기존 옷과 단색 그림자 110px로 세워 구별되는가, 6가지 특징(소매·아래 길이·겹침·후드·넉넉함·배색 면) 중 둘 이상이 기존 모든 옷과 다른가(art/아이템기획/도구/silhouette.py)']
for it in ITEMS:
    json.dump(it, open(OUT + it['key'] + '.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

# 줄: 같은 우선순위 안에서는 A(오래 걸림) → B → C. 이미 그림 방이 만드는 wind·vest·hoodie는 줄에서 빼고 "완료 확인"으로 둔다.
order = sorted([i for i in ITEMS if i['status'] == '기획'], key=lambda i: (i['priority'], 'ABC'.index(i['grade'])))
lines = ['# 공장 줄 제안 (2026-11-24 기획 방). 한 줄에 키 하나, 위에서부터 만든다. "#"은 설명.',
         '# 사용자 결정 전 초안이다. 본기지가 결정을 반영해 art/전신/공장/줄.txt 로 옮긴다(이 파일은 그림 방 폴더 규칙 때문에 명세/ 안에 둠).',
         '# A(모양 옷)는 앱 크기 계획(design/A9 5장)이 정해지기 전에는 판 40장까지만 만들고 앱에 넣지 않는다.',
         '# 완료 확인(그림 방): wind vest hoodie']
for i in order:
    lines.append(f"{i['key']}\t# {i['grade']} {i['kind']} · {i['name']} · {i['wave']}")
open(OUT + '줄-제안.txt', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print(len(ITEMS), '개 명세,', len(order), '줄')
