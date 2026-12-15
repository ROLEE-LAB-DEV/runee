# 결과: 고른 체형 몸 판 위에 Codex로 머리 그리기 시험 + 운영자 그림 도구 (2026-12-16 밤)

지시문 `briefs/그림-닮은러너-Codex머리그리기.md`, 기준 결정 `briefs/결정-2026-12-16-닮은러너.md`.
진짜 사람 사진 0장(`art/사진시범`·`art/사진시험`은 열지 않음). Codex 그림 생성 **18장**(40장 한도 안, 3장 이하씩 포그라운드, 모두 `--ephemeral`, 실패·다시 그림 0장), 검수 호출 1번. 돈 0원. `app/`·엔진·앱 그림·기존 도구는 고치지 않았다. 커밋하지 않았다.

## 한 줄 결론

**조건부로 된다.** 사진 대신 넣은 3명 모두 결과에서 입력 인물로 알아볼 수 있다(Codex 두 번째 눈 판정 4건 모두 "상"). 기본 인물 사이에 둬도 그림결이 거의 튀지 않는다. 1명당 Codex 호출 **둥근 몸 4번, 마른 몸 2번**, 손 보정 0장이다. 묶음 파일을 앱의 "그림 파일 가져오기"로 넣으면 홈 캐릭터가 바로 그 얼굴로 바뀐다. 다만 이번 시험의 입력은 **같은 그림결의 그림 얼굴**이었다. **진짜 사진을 이 그림결로 옮기는 단계는 시험하지 못했다.** 이 단계가 남은 가장 큰 불확실성이다(아래 "사람 시범 전에 남은 것" 1번).

## 무엇을 했나

### 1. 사진 대신 쓴 입력 (기존 32명 중 받는 체형과 다른 체형 3명)

| 입력 | 인물(원래 체형) | 받는 몸(고른 체형) | 머리 |
|---|---|---|---|
| A | `slim-as-perm` 남, 마른 | `round-buzz` 남, 둥근 | 가운데 가르마 웨이브 펌 |
| B | `slim-half-bun` 남, 마른 | `round-buzz` 남, 둥근 | 반묶음 장발(긴 머리) |
| C | `f-round-hippie-perm` 여, 둥근 | `f-slim-pixie` 여, 마른 | 어깨 길이 곱슬 히피펌(긴 머리) |
| D | A와 같음 + "안경을 쓴 사람" | `round-buzz` | A와 같음 |

- "사진": 그 인물의 3단계 서기 원본에서 머리·어깨만 잘라 밝은 벽 바탕의 셀카 꼴로 만들었다(`face_draw.py photo`, `art/점검/닮은러너/입력/`).
- 기준 비교: 받는 체형으로 그린 같은 인물 그림은 없다. 그래서 입력 얼굴, 그리고 같은 머리를 받는 체형으로 그린 기본 인물(`round-as-perm`·`round-half-bun`·`f-slim-hippie-perm`)과 견줬다.

### 2. 받는 몸 판: "머리 지운 판" 대 "기존 판 그대로 두고 머리만 바꾸기"

같은 2칸(A의 L1 서기, C의 L5 서기)을 세 지시문으로 그려 견줬다(6장). `견줌판/지시문3가지-*.jpg`

| 지시문 | 판 | 닮음 | 얹었을 때 | 판정 |
|---|---|---|---|---|
| p1 | 기존 판 그대로, 머리만 바꾸기 | 좋음 | 크기 배율 0.80~0.81, 목 이음 같음 | 쓸 만함 |
| p2 | 머리(머리카락+턱 위 얼굴)를 지운 판 | 좋음 | 머리 크기를 모델이 정해서 C에서 0.785로 작아짐. 판의 지운 자리에 옛 머리 조각이 조금 남아 지시가 흔들릴 수 있음 | 버림 |
| **p3** | p1 + "이용자가 자기를 알아봐야 함" + 피할 것 목록 + 얼굴 특징 한 줄 | 가장 좋음(A의 웨이브·눈썹이 입력에 가장 가까움) | p1과 같음 | **고름** |

**기존 판을 그대로 두는 쪽(p1·p3)을 골랐다.** 근거: 옛 머리가 크기·자리·목 각도의 기준이 되어 머리가 커지지 않는다. 지운 판을 따로 만들 필요도 없고 판에 조각이 남을 걱정도 없다. 둘의 닮음 차이는 작다. p3의 "얼굴 특징 한 줄"은 운영자(본기지 Claude)가 사진을 보고 쓴다. 빼도 p3는 돌아간다.

### 3. Codex로 머리 그리기 (p3)

- 둥근 몸은 **L1·L9 × 서기·달리기 = 4장**, 마른 몸은 **L5 × 서기·달리기 = 2장**. A·B는 4장씩, C는 2장, D(안경)는 4장이다.
- 모델 `gpt-6.1-terra` medium `--ephemeral`(전역 지침 표: 그림 작업). 몸 판은 앱 그림을 초록 판에 얹은 긴 변 1024 JPEG, 사진도 긴 변 1024 JPEG로 붙였다.
- 장당 32~50초. 3장을 함께 돌려 **둥근 몸 4장은 약 1.5분, 마른 몸 2장은 약 50초**에 그렸다. 18장 모두 한 번에 됐다(다시 그림 0).
- 결과: `견줌판/그린머리-모음.jpg`. L1은 볼·턱이 통통하고 L9는 갸름하다. 몸 단계에 맞게 얼굴 살집이 바뀌면서 눈·눈썹·머리 모양은 유지된다.

### 4. 합성 (9단계 × 서기·달리기 × 옷 3가지 = 1명당 54장, 4판 216장)

`head_only_compose.py`는 그대로 두고, 이어 고친 새 파일 `art/전신/도구/face_compose.py`를 만들었다. `face_draw.py compose`가 이 파일을 부른다. 고친 것:

1. **옛 목 지우기**: 받는 몸의 옛 목 피부·윤곽을 턱 아래까지 지운다. 대신 같은 몸 위에 그린 새 머리의 목을 길게 떼어(턱 아래 얼굴폭 0.62) 그 자리를 채운다. 싱글렛 어깨 피부는 기본 반팔 옷 지도로 가려 지우지 않는다.
2. **목 옆 검은 네모 없애기**: 지난 시험의 "목 둘레 조각" 상당수는 옛 그림 조각이 아니었다. "빈틈 메우기"가 오목한 곳까지 칠하면서 투명 픽셀의 검은색을 섞은 것이었다. 사방이 막힌 구멍만 메우게 바꿨고, 새 목이 옷 목둘레까지 닿지 못한 초승달 틈은 불투명 둘레 색으로 메운다.
3. **재킷 깃**: 깃 위쪽에서 옷이 아닌 조각(옛 턱·귀 윤곽)을 지운다. 옛 턱에 가려 계단·가로줄로 잘린 깃 윗선을 이동 평균으로 이어, 그 열의 깃 색으로 위로 늘인다. 지퍼 줄은 지우지 않는다.
4. **L4→L5 머리 크기 계단 없애기**: 둥근 몸은 L1~L4에 L1 머리, L5~L9에 L9 머리를 쓴다. 그대로 두면 L4→L5에서 얼굴 폭이 **약 15% 줄었다**(Codex 검수 1순위 지적). 단계마다 "새 얼굴 폭 / 받는 몸 원래 얼굴 폭"을 재서 L1~L9가 한 직선이 되도록 배율을 곱한다(L4 약 0.95배, L5 약 1.12배). 고친 뒤 비율은 단계마다 0.97~1.05로 매끄럽다.
5. **틀 그대로**: 받는 몸 앱 그림과 같은 가로·세로 틀로 되돌린다. 그래서 앱의 옷 지도(`-cloth`·`-zone`)·번호표 자리가 그대로 맞는다. 틀 밖으로 나간 머리카락은 216장 모두 0픽셀이다.

### 5. 안경 (D)

"안경을 쓴 사람" 한 줄을 더해 4장을 그렸다. 네 장의 테 모양·색·위치가 같다. 합성 216장 가운데 D 54장 모두 안경이 어긋나거나 깨지지 않았다(`견줌판/목확대-asperm-gl.jpg`, Codex 판정 "통과"). 안경은 머리 그림에 들어가므로 앱의 안경 덧그림과 상관없다. 닮은 그림을 입는 동안 앱은 안경 덧그림을 끈다(A18 5장).

### 6. 판정

견줌판(입력 얼굴 | 9단계 × 자세 × 옷 | 아래 줄 인증 카드 크기 몸 높이 120·60px): `art/점검/닮은러너/견줌판/전체-<asperm|halfbun|hippie|asperm-gl>.jpg`. 목 확대: `목확대-*.jpg`.

| 입력 | Codex 그림 | 걸린 시간(그리기 + 합성) | 손 보정 | 닮음 | 그림결 | 흠(고친 뒤) | 어려 보임·놀림 |
|---|---|---|---|---|---|---|---|
| A 둥근 남 | 4 | 약 1.5분 + 50초 | 0 | 상 | 거의 안 튐 | 폰: 없음. 확대: 재킷 깃과 턱이 맞닿는 선이 평평함, 싱글렛 목 옆 색 경계 | 볼살·눈웃음 탓에 "다소 어려 보임"(Codex). 입력 얼굴 자체의 인상 |
| B 둥근 남 긴 머리 | 4 | 약 1.5분 + 50초 | 0 | 상 | 약간(조금 더 사실적) | 폰: 없음. 확대: L9 재킷 턱이 깃에 묻힌 느낌 | 없음(가장 성인답다) |
| C 마른 여 긴 곱슬 | 2 | 약 50초 + 50초 | 0 | 상 | 약간 | 폰: 없음. 확대: 달리기 싱글렛 어깨 옆 작은 검은 조각, 곱슬 끝 초록 번짐 조금 | 머리숱이 커서 마른 몸 위에서 머리가 커 보임(Codex "다소") |
| D 안경 | 4 | 약 1.5분 + 50초 | 0 | 상 | 거의 안 튐 | A와 같음 | A보다 덜함 |

- **Codex `gpt-6.3-astra` high 두 번째 눈**(`검수/codex-검수.md`, 보낸 것은 1024px JPEG 2장 합 0.35MB): **종합 "조건부"**. 고칠 것 1순위는 L4→L5 머리 크기였고 이번에 고쳤다(4절 4번). 2순위 재킷 깃·턱 이음과 3순위 작은 조각은 확대해야 보이는 정도로 남아 있다. 검수판은 4번 고침 전 판이다.
- **1명 처리 시간**(기계): 그리기 1~1.5분 + 합성 약 50초 + 묶음 몇 초. 운영자가 검수판을 보는 시간을 더해 1명 5분 안팎이다. 하루 수십 명도 시간으로는 된다(구독 한도는 따로).
- 묶음 크기: 1명 126파일(본그림 54 + 지도 54 + 작은 그림 18), **약 3.9~4.1MB**. 한도 40MB의 1/10이다.

### 7. 운영자 그림 도구: `art/전신/도구/face_draw.py`

처리 폴더는 개발 방 도구와 같은 `tools/face/work/<사진 id>/`(git 밖)이고, `order.json`·`photo.jpg`·`out/whole/` 꼴도 같다. 그래서 `tools/face/face.mjs`의 pull·push·drop·clean과 그대로 이어진다.

```
node tools/face/face.mjs pull
python -I art/전신/도구/face_draw.py all <사진 id> --desc "얼굴 특징 한 줄(영어)" [--glasses] [--hair photo|<헤어 id>] [--kits base,jacket,race|all]
  → 사진을 긴 변 1024 JPEG로 줄임 → Codex 머리 그리기(둥근 4장·마른 2장, 3장씩) → 합성 → 검수판 work/<id>/sheet.jpg → 묶음 work/<id>/<그림id>.face
  → 이 PC의 사진(원본·줄인 사본·임시 사본) 지우기
(검수판을 눈으로 보고)
node tools/face/face.mjs push <사진 id>
node tools/face/face.mjs drop <사진 id>     # 문지기의 사진 지우기
node tools/face/face.mjs clean <사진 id>
```

- 낱 단계: `shrink | draw | compose | sheet | pack | wipe`. 다시 돌리면 이미 있는 머리는 건너뛴다. 한 칸만 다시 그리려면 `raw/L1-stand.png`를 지우고 `draw --only L1-stand`.
- 체격(남/여)은 `order.json`의 인물 id로, 체형은 `bodyType`으로 정한다. 받는 몸과 묶음의 인물 이름은 그 체격·체형의 짧은 머리 인물(`round-buzz`·`f-round-pixie`·`slim-buzz`·`f-slim-pixie`)이다. 앱은 입을 때 그 인물로 바꾸고 벗으면 돌아간다(A18 5장).
- 헤어 선택: `--hair photo`(사진대로, 기본값) 또는 `--hair <헤어 id>`(예: `pixie`, `side-part`. 16종 설명 내장). `--hair`는 지시문만 만들어 보고 그림으로 시험하지 않았다.
- `all`을 Codex 호출 없이(머리가 이미 있는 폴더로) 끝까지 돌려 봤다: 48초, 묶음 검사 통과, 사진 두 장 지움 확인.
- **앱 확인**: 개발 화면 `?face=1`, 412×915에서 처음 설정(남성형·둥근)을 마치고 "나를 닮은 러너 → 그림 파일 가져오기"로 `test-asperm.face`를 넣었다. "그림을 넣고 입혔어요"가 뜨고, 홈 캐릭터가 입력 얼굴(가르마 웨이브)로 그려졌다. 콘솔 오류 0. 캡처: `briefs/그림-닮은러너-Codex머리그리기-그림/앱-가져오기-홈.jpg`. 시험 기기 자료(저장소·IndexedDB)는 지웠다.

## 고른 지시문 전문 (p3, 둥근 남 L1 서기 예. 단계·자세·체형·안경·헤어 줄은 도구가 바꿔 넣는다)

```
Use the image generation tool in EDIT mode to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality.
Attached images in order:
FIRST image = the picture to edit: a Korean adult man with a soft, round, plump build, body stage 1 of 9 (heaviest), standing. Keep EVERYTHING below the chin exactly the same: the body shape and size, neck thickness, posture and pose, arm and leg positions, outfit and its colors, shoes, watch, camera angle, framing, lighting and the flat chroma-key green background.
SECOND image = a reference photo of a different person (the user who will play with this character; they must recognize themselves). Use it only for the face and the hair.
CHANGE ONLY THE HEAD of the FIRST image: remove its face and hairstyle completely, with no trace of the old short hair, and give the character the face and hair of the person in the SECOND image.
HEAD SIZE AND PLACE: the new head has exactly the same size, position, tilt and facing direction as the head in the FIRST image, sitting on the same neck. Do not make the head bigger.
LIKENESS: the new face must clearly look like the person in the SECOND image: copy the face shape, eye shape and eye spacing, eyelids, eyebrow shape and thickness, nose, mouth and lips, jawline, skin tone and any facial hair, translated into the art style of the FIRST image.
Notes on this person's face: <얼굴 특징 한 줄>
FACE FULLNESS: match the face to this body: on this plump body the cheeks, jaw and chin are softly fuller and rounder, but every feature of the person (eye shape, eyebrows, nose, mouth, face shape, skin tone) stays recognizable as the same person.
HAIR: copy the hairstyle from the SECOND image (shape, length, part, fringe, volume, how it is tied) and its natural hair color. Long hair may fall naturally over the shoulders.
No glasses unless the SECOND image clearly shows glasses.
AVOID: a generic face, a younger-looking face, a bigger head, a thinner or thicker neck than the FIRST image, a visible seam at the neck, changing the body or clothes.
Art style: exactly the art style of the FIRST image: theatrical 3D animated feature film look with natural Korean adult facial features, matte natural skin without pores, sweat or wrinkles, soft natural daylight from the upper left, about 4 heads tall. Clearly an adult in the late twenties to thirties, never childlike: adult proportions, adult face, no oversized head, no big baby eyes.
The result must be an original character in this art style; do not copy any existing animated film, cartoon, game or mascot character. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.
FRAMING: portrait 1024x1536, exactly one character, the whole body visible from the top of the hair to the shoe soles, at exactly the same place and size as in the FIRST image.
BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge, as in the FIRST image. No gradient, no floor line, no shadow on the ground. No green on the character.
Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible problem, one line each.
```

안경을 고르면 "No glasses unless…" 줄이 다음 줄로 바뀐다: "GLASSES: the person wears a pair of simple thin dark-brown rectangular eyeglasses with clear lenses, sitting naturally on the nose and ears. No sunglasses, no tinted lenses." 마른 몸과 둥근 L9는 FACE FULLNESS가 "slimmer" 쪽으로 바뀐다.

## 남긴 것

- 새 도구: `art/전신/도구/face_draw.py`(운영자 도구), `art/전신/도구/face_compose.py`(합성, `head_only_compose.place`를 이어 고친 판)
- 결과(30MB): `art/점검/닮은러너/`
  - `입력/` 사진 대신 쓴 얼굴 3장
  - `머리/<asperm|halfbun|hippie|asperm-gl>/` Codex가 그린 원본 14장 + `draw.json`(지시문 갈래·시간) + `compose.json`(합성 수치)
  - `견줌판/` 전체·목 확대 4명, 지시문 3가지 견줌, 그린 머리 모음·안경
  - `검수/` Codex 질문·답·보낸 그림 2장
  - `묶음/test-asperm.face`, `test-hippie.face`: 앱 "그림 파일 가져오기"로 바로 넣어 볼 수 있음(그림 인물이라 사진 정보 없음)
- 작은 사본(0.8MB): `briefs/그림-닮은러너-Codex머리그리기-그림/` 앱 캡처, 전체 견줌판 2장, 안경 목 확대, 그린 머리 모음, Codex에 보낸 모음
- 지운 것: 처리 폴더 시험분(`tools/face/work/test-*`, `v-*`), 임시 폴더 `%TEMP%\facedraw`, Codex 원본 저장 폴더 18개(`~\.codex\generated_images\` 이번 호출분만). 디스크 여유는 시작 24.56GB → 끝 24.65GB.

## 사람 시범 전에 남은 것

1. **진짜 사진 → T5 그림결 옮기기 확인(가장 큼).** 이번 입력은 그림 얼굴이었다. 그래서 닮음·그림결 판정이 실제보다 좋게 나왔을 수 있다. 사진은 조명·각도·배경·표정이 제각각이다. 대표 얼굴은 보내지 않는다는 규칙이 있으므로, **본인 동의를 받은 지인 1명 사진 또는 저작권·초상권이 정리된 공개 얼굴 사진(예: 생성형 가상 인물 사진)**으로 2~4장 시험이 필요하다(결정 1).
2. 재킷 깃과 턱이 맞닿는 선, 싱글렛 목 옆 색 경계, 곱슬 끝 초록 번짐 조금: 모두 확대해야 보인다. 손질하면 반나절이다.
3. 옷은 3가지(기본 반팔·재킷·싱글렛)만 봤다. 도구는 `--kits all`로 7벌을 다 만들지만 하프집·겨울 옷은 눈으로 보지 않았다. 묶음에 없는 옷은 앱이 기본 옷으로 그린다.
4. 달리기 컷(run1b·run-mid·run2·run-mid2)은 만들지 않았다. 앱은 첫 달리기 그림으로 대신한다(A18 4장). 달리기 영상에서 한 장 튕김으로 보인다.
5. 체격·체형 4갈래 중 `f-round-pixie`(둥근 여)와 `slim-buzz`(마른 남) 받는 몸은 시험하지 않았다. 도구는 같은 길로 돈다.
6. `--hair <기본 헤어>` 갈래(사진 얼굴 + 기본 헤어)는 지시문만 있고 그림 시험이 없다.

## 타겟에게 맞는가

인증 카드 크기(몸 높이 120·60px, 각 견줌판 아래 줄)에서 머리 모양·얼굴 인상이 살아 있어, 30대 생활 러너가 "이거 나네" 하고 단톡방에 올릴 만한 수준이다 → **맞다.** 다만 둥근 얼굴 입력(A·C)은 눈웃음·볼살 때문에 조금 어려 보일 수 있다. 성인으로 읽혀야 하므로 사람 시범에서 이 점을 꼭 본다.

## 본기지에 올릴 결정 사항

1. **진짜 사진으로 하는 그림결 시험을 어떻게 할지.** (가) 동의를 받은 지인 1~2명 사진으로 2~4장(추천: 실제 조건에 가장 가깝다. 동의서는 앱 동의 문구를 그대로 쓴다) / (나) 생성형 가상 인물 사진으로 먼저(초상권 걱정 없음. 다만 진짜 사진의 잡음은 덜함) / (다) 사람 시범 6명에서 바로. 대표 사진은 쓰지 않는다는 규칙은 그대로 뒀다.
2. **지시문은 p3(기존 판 그대로, 머리만 바꾸기 + 얼굴 특징 한 줄)로 정할지.** 추천: 정한다. "얼굴 특징 한 줄"은 본기지 Claude가 사진을 보고 영어로 쓴다(사진을 이미 보는 단계라 추가 노출 없음).
3. **둥근 몸 머리 장수는 4장(L1·L9 양끝) 그대로 둘지.** 이번에 단계 사이 배율 잇기로 L4→L5 계단을 없애 4장으로 충분했다. 추천: 4장 유지. 더 부드럽게 하려면 L5를 더해 6장(1명당 Codex 6번)이다.
4. **묶음에 넣을 옷 범위.** 추천: 시범은 7벌 모두(`--kits all`, 묶음 약 9MB 예상). 하프집·겨울 옷은 시범 전에 검수판으로 한 번 본다. 3벌만 넣으면 나머지 옷을 입었을 때 기본 반팔로 보인다.
5. **묶음의 인물을 받는 몸(짧은 머리 인물)으로 둘지.** 지금은 입을 때 앱이 그 인물로 바꾼다. 이용자가 고른 인물 이름으로 짓고 싶으면, 받는 몸 그림의 틀이 그 인물 그림과 달라 옷 지도·자료를 묶음에 함께 넣어야 한다. 추천: 지금 방식 유지.
6. **남은 확대 흠 손질(반나절)을 사람 시범 전에 할지.** 추천: 1번 시험 결과를 보고 같이 한다.
7. **보관할 것**: `art/점검/닮은러너/`(30MB) 가운데 `머리/` 원본 14장(17MB)은 다시 합성할 때 쓴다. 본기지 검수가 끝나면 견줌판·묶음만 남기고 지워도 된다.
