# 엔진 같은 결과·속도 점검 도구 (2026-12-17)

엔진(`engine/`)을 빠르게 하거나 고칠 때 "결과가 한 자리도 바뀌지 않았는지"와 "얼마나 빨라졌는지"를 보는 도구다. 지시문 `briefs/개발-엔진-오래쓴사람-계산.md`.

| 파일 | 하는 일 |
|---|---|
| `gen.mjs` | 시드를 고정해 1년·3년치 달린 기록을 만든다. 앱처럼 줄인 길, 걷기·손 입력·심박·나뉜 기록·같은 id·늦게 들어온 기록·GPS 튐·멈춤을 섞는다. |
| `golden.mjs` | 앱이 부르는 차례대로 엔진을 불러 나온 값 전체를 고정본(`engine/test/golden/*.jsonl.gz`)과 견준다. `--write`는 고정본을 새로 쓴다(규칙을 일부러 바꿀 때만). |
| `bench.mjs` | node에서 기록 100·300·600개 속도를 잰다. `--engine <index.js>`로 앞 판과 견준다. |
| `bench-phone.mjs` | 같은 재기를 4배 느린 크롬에서 한다(폰 흉내). |
| `bench-core.mjs` | 두 재기 도구가 함께 쓰는 본체. |

```
node tools/engine-check/golden.mjs --set small --set 1y --set 3y
node tools/engine-check/bench.mjs
node tools/engine-check/bench-phone.mjs
```

고정본은 바꾸기 전 엔진(커밋 79ad3992의 `engine/`, 판 `runee-engine/3.2`)으로 만들었다. 규칙을 바꾸는 일(판 번호를 올리는 일)이 아니면 고정본을 다시 쓰지 않는다.
