# tools/morph — 몸 9단계 그림 계산 도구 (2026-12-09)

지금 5단계 몸 그림을 기준점으로 두고, 사이 단계(L2~L8)를 **OpenCV 흐름 계산(DIS)으로 이웃 그림을 이어 만든다.** AI 그림 생성 없음. 같은 입력이면 같은 출력(난수·시각 없음). Python 3 + numpy + opencv + Pillow만 쓴다(`python -I`로 실행).

결정 `briefs/결정-2026-12-09-몸9단계.md`, 지시문 `briefs/그림-몸9단계-계산.md`, 결과 `briefs/그림-몸9단계-계산-결과.md`.

## 순서

```
python -I tools/morph/measure.py                    # 줄 세우기 → art/몸9단계/levels.json (몇 초)
python -I tools/morph/build.py --person f-round-bob # 인물 하나(약 2.5분). 인자 없으면 32명 전부. 메모리가 적은 PC라 한 번에 한 인물씩
python -I tools/morph/assemble.py                   # rows/*.json → 검사.csv, levels.json에 실제 값 채우기, glasses-sprites.json
node tools/morph/dump-tables.mjs                    # app/character/whole-*.js 숫자 표를 읽어 data/source-tables.json (app/는 읽기만)
python -I tools/morph/tables.py                     # data/tables-L.json (색 표·안경·번호표 자리를 L 이름으로)
python -I tools/morph/sheets.py lineup              # 모음/줄세우기-*.jpg (눈 검수), flagged: 걸린것-*.jpg, small: Codex용 1024px JPEG
python -I tools/morph/skip_test.py                  # 시범: 1·3·5만 있다고 치고 2·4를 계산해 진짜와 견줌 → art/몸9단계/시범/
```

## 파일

| 파일 | 하는 일 |
|---|---|
| `morphlib.py` | 읽기·저장·면적·흐름·휘기·섞기 공용 함수, 상수(FRACS, SNAP, 옷 목록) |
| `measure.py` | stand·run 면적을 재서 기준 사슬과 L1~L9의 (a,b,t)를 정한다 |
| `build.py` | 묶음(인물·자세·옷)마다 흐름을 한 번 구해 본 그림·겹 그림·머리 소품·작은 그림을 만든다. 자동 검사와 당김·대체 |
| `assemble.py` | 검사 표(`검사.csv`)와 `levels.json` 실제 값 |
| `tables.py`, `dump-tables.mjs` | 앱 숫자 표를 새 이름으로 이어 계산 |
| `sheets.py` | 눈 검수 모음 그림 |
| `skip_test.py` | 1·3·5단계만 그리는 길의 시범 |

## 규칙 요약

- **같은 L이면 같은 몸**: 한 자세 계획(stand 또는 run) 안에서 모든 옷·겹 그림·머리 소품에 같은 (a,b,t)를 쓴다. run·run-mid·run2는 한 계획이다(컷마다 몸 크기가 깜빡이지 않게).
- **겹 그림**(cloth·mask·zone)은 본 그림에서 구한 흐름을 똑같이 쓴다. 이 그림들은 R·G·B 채널마다 0~255의 부드러운 가중치 지도(가장자리만 중간값)라서 **알파 없이 선형으로 휘고 섞는다**(값 종류를 되돌릴 필요가 없다). 본 그림과의 어긋남은 `leak_*`(겹 그림이 본 그림 알파 밖으로 번진 비율)로 잰다.
- **머리 소품**(headwear)은 소품 그림만으로는 흐름을 못 구해서(소품이 작고 비어 있다) 같은 자세 기본 옷 묶음의 흐름을 빌려 쓴다.
- **t가 0**(기준 그림 그대로)이면 원본 파일을 이름만 바꿔 복사한다(L1, L9, 대체한 그림).
- **너비**: 단계마다 그림 너비가 다르다(몸 폭 + 양옆 4%). 가운데 맞춤 틀에서 계산하고, 결과 너비는 두 기준 너비를 t로 섞은 값이다(가운데에서 자른다).
- **작은 그림 -s**: 계산한 본 그림을 높이 360으로 줄여 만든다(기본 옷만 있다). **안경 -glasses**: 가까운 기준의 그림을 복사하고 자리는 `data/tables-L.json`.

## run2 다시 만들기 (2026-12-10, 지시문 `briefs/그림-run2-다시.md`, 결과 `briefs/그림-run2-다시-결과.md`)

사이 단계(L2~L8)의 run2는 원본 run2의 팔 자세가 단계마다 다른 사람이 많아 지난 계산에서 팔이 두 겹으로 보였다. 팔 자세가 같은 단계끼리만 이어 다시 만들었다.

앱 쪽 그림이 L 이름으로 바뀌어 원본 1~5단계 run2(와 run·run-mid)는 git에서 꺼내 쓴다(다시 돌릴 때만):
`git archive ae8e6cb4^ app/assets/character/whole | tar -x -C art/몸9단계/_orig-run2 --wildcards '*run2*' '*-run.webp' '*-run-mid.webp'`

```
python -I tools/morph/run2_diagnose.py [시작 끝]   # 사람마다 단계 쌍 10개의 팔 자세 초과분 → art/몸9단계/run2-진단/<사람>.json (사람당 약 2초)
python -I tools/morph/run2_classes.py              # 자세 묶음 → art/몸9단계/run2-자세묶음.json (초과분 4.5 미만이면 같은 자세)
python -I tools/morph/run2_build_all.py [시작 끝]  # 칸마다 방법을 골라 art/몸9단계/_run2-new/ 에 만든다(사람당 약 3초)
python -I tools/morph/run2_finish.py --install --rows --tables   # out/whole로 복사, rows·run2-다시.csv·data/tables-L-run2.json
# 모음 그림은 run2_sheet.py의 level_row·triple_sheet 함수를 파이썬에서 불러 만든다
```

| 파일 | 하는 일 |
|---|---|
| `run2_diagnose.py` | 이웃이 아닌 쌍까지 10쌍을 흐름으로 맞춘 뒤 색 차이를 재고 run의 같은 쌍 값을 빼 `excess`(자세 때문에 생긴 초과분)를 낸다. 같은 자세 0~3, 다른 자세 8 이상으로 갈린다 |
| `run2fix.py` | 칸 선택(`choose`)과 만들기(`build_person`). keep=계획 두 기준이 같은 자세라 그대로, planpair/classmorph=같은 자세 묶음 안에서 목표 몸 면적을 감싸는 쌍을 섞기, snap=가까운 기준 그림 그대로. 잔상지수=초과분×4t(1-t)가 4.5를 넘는 후보는 버린다. `OVERRIDES`에 눈으로 고른 칸 2개 |
| `run2_finish.py` | 복사, `run2-다시.csv`, 앱 숫자 표(run2 칸만, 안 바뀐 칸은 지난 표와 같음을 1,008칸 대조) |
| `run2_sheet.py` | 눈 검수 모음 그림 |

가장자리 잘림은 이제 가로를 넓혀 푼다(`mid_wide`). 원본 그림 자체가 틀 가장자리에 닿아 있는 사람은 기준보다 늘었을 때만 잘림으로 본다(`judge2`).
