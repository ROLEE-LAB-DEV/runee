# art/몸9단계 — 몸 모양 9단계(L1~L9) 그림 묶음 (2026-12-09)

만든 도구: `tools/morph/` (README 참고). 결과 보고: `briefs/그림-몸9단계-계산-결과.md`.

| 자리 | 내용 |
|---|---|
| `out/whole/` | 전신 그림 20,969장. 이름 `<인물>-L<1~9>-<자세><옷>[-cloth\|-mask\|-zone\|-s\|-glasses].webp` (원래 이름에서 단계 숫자만 `L1`~`L9`) |
| `out/headwear/` | 머리 소품 1,728장 (`<인물>-L<n>-<stand\|run>-<beanie-ivory\|cap-black\|cap-cream>.webp`) |
| `levels.json` | 인물별 계획·결과. `plans.stand`(서기)·`plans.run`(run·run-mid·run2 세 컷 공용). 각 `levels[L]`: `a,b,t`(계획), `a_used,b_used,t_used`(실제), `action`, `target_change_pct`/`actual_change_pct`(시작 몸 면적 대비 변화%, 변하는 방향이 +). `chain`: 쓴 기준 단계, `dropped_stages`: 뺀 단계, `substituted`: 계산 대신 당김·대체한 그림 목록 |
| `검사.csv` | 그림 묶음(인물·자세·옷)×L마다 한 행(4,608행). 열 설명은 `tools/morph/assemble.py` 머리말 |
| `data/tables-L.json` | 앱 숫자 표(`app/character/whole-*.js`의 STATS·CLOTH_STATS·BIB·GLASSES 등)를 `<인물>-L<n>-<자세>` 키로 이어 계산한 값 |
| `data/source-tables.json` | 위의 원본 표(앱 파일을 읽기만 해서 뽑음) |
| `glasses-sprites.json` | 안경 덧그림을 어느 기준 단계 것으로 복사했는지 |
| `모음/` | 눈 검수 모음(줄세우기-stand·run-NN.jpg 인물 4명씩, 걸린것-NN.jpg) |
| `시범/` | 1·3·5단계만 그렸다고 치고 2·4를 계산한 시범(시범.csv, 시범-<옷>-<자세>-NN.jpg) |
| `rows/` | build.py가 남긴 행별 원자료(assemble·tables·fix_small이 읽는다) |
| `codex-검수.md` | Codex(gpt-6.1-terra medium) 눈 검수 답 |

## 검사 문턱 (build.py 상단)
- 반투명 늘음: 계산한 그림의 반투명 화소 비율이 두 기준 중 큰 쪽보다 0.05(절대값) 넘게 늘면 의심. 대조(0.3~0.7)를 높여 만든 뒤라 걸림이 적다.
- 면적 순서: 면적이 두 기준 면적 사이를 시작 면적의 0.4% 넘게 벗어나면 의심.
- 가장자리 잘림: 가로를 자른 뒤 좌우 3칸 안에 알파가 남으면 의심.
- 겹 그림 번짐: 겹 그림이 본 그림 알파 밖에 있는 비율이 기준보다 0.02 넘게 늘면 의심(걸린 것 0).
- 걸리면 t를 가까운 기준 쪽으로 0.6배·0.35배 당겨 다시 재고, 그래도 걸리면 가까운 기준 그림을 그대로 쓴다(대체).
- `seq_flag`(L1→L9 면적이 앞 단계보다 0.4% 넘게 뒷걸음)는 알림만 한다. 옷·자세마다 기준 그림 면적 순서가 달라서 생기고, 고칠 수 없다(기준 그림 자체의 차이).

## 알파 대비
계산한 그림(t가 0이 아닌 것)은 합친 알파에 `clip((a-0.3)/0.4, 0, 1)`을 걸었다. 두 기준 그림의 몸 윤곽이 어긋난 곳(밑단·팔 옆)의 흐릿한 유령을 지우려는 것이다. 윤곽 가장자리 안티앨리어싱이 조금 거칠어지지만(폰 화면 크기에서는 구별이 어렵다) 반투명 화소 비율이 기준 그림 수준으로 돌아온다.

## run2 다시 만들기 (2026-12-10)
사이 단계(L2~L8)의 run2 120칸(6개 파일씩 720장, 12.7MB)을 `out/whole/`에서 다시 만들었다. 바꾼 칸과 방법은 `run2-다시.csv`, 사람별 자세 묶음은 `run2-자세묶음.json`·`run2-진단/`, 숫자 표는 `data/tables-L-run2.json`, 모음은 `모음/run2-다시-*.jpg`, Codex 검수는 `codex-검수-run2.md`. 결과 보고 `briefs/그림-run2-다시-결과.md`. (`rows/`의 run2 기본 옷 행과 `levels.json`·`검사.csv`의 run2 값은 지난 계산 그대로일 수 있다. 기준은 `run2-다시.csv`.)
