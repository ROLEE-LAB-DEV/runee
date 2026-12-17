# 닮은 러너 운영 안내 (2026-12-16)

이용자가 보낸 사진으로 머리를 그려 돌려주는 운영자 도구입니다. 도구 설명은 `face.mjs` 맨 위, 그림 도구 설명은 `art/전신/도구/face_draw.py` 맨 위, 설계는 `design/A18-닮은러너-받기돌려주기.md`.

## 운영 규칙

- **사진은 Codex(OpenAI)만 봅니다. 운영자(Claude)는 사진을 열지 않습니다.** `photo.jpg`·`photo-1024.jpg`는 열지 않고, 검수판(`work/<id>/sheet.jpg`)과 `check.md`만 봅니다. 앱 동의 문구가 "운영자는 보통 사진을 열어 보지 않아요"라고 약속하니, 이용자가 그림이 잘못 나왔다고 문의한 때처럼 꼭 필요할 때만 열고 그 이유를 처리 기록에 남깁니다.
- **그리기는 두 단계입니다(2026-12-16 낮).** 먼저 사진을 기본 인물 그림결의 얼굴 한 장(`work/<id>/face-t5.png`)으로 옮기고, 그 그림 얼굴을 몸 판 위에 그립니다. 사진을 바로 몸 판에 넣으면 머리가 실사로 나와 튀었습니다. `face-t5.png`는 그림이라 운영자가 봐도 됩니다(검수판 맨 왼쪽 칸).
- **사진 상태를 고르게 만듭니다(2026-12-18 3차).** 그림결 얼굴 단계에 보내는 사진은 긴 변 768로 줄이고 잔결을 누그러뜨립니다. 흑백 사진이면 피부색·머리색 문장을 더합니다(화면에는 "흑백 사진"만 찍힘). 표정은 사진대로(환한 웃음은 환하게) 옮깁니다.
- **앱 기본 머리로 그리기**: `all <id> --hair <헤어id>`(앱 전신 인물의 머리 16종. 남 `two-block`·`dandy`·`side-part`·`short-curly`·`as-perm`·`half-bun`·`buzz`·`short-up`, 여 `bob`·`ponytail`·`wavy-short`·`long-straight`·`top-bun`·`braid`·`pixie`·`hippie-perm`). 얼굴은 그림결 얼굴에서, 머리 모양만 바꿉니다. 결과 `briefs/그림-닮은러너-3차-결과.md`.
- **섞은 안(2026-12-18 대표 결정): 머리색·안경은 앱에서, 머리 모양은 미리보기로 고른 뒤 온전한 판.** `all`이 이제 안경 층(`<id>-glasses.webp`, 머리 그림 판마다 Codex "안경만 더하기" 1장)과 그림마다 머리 기준값을 만들어 묶음 `face.json`의 `glasses`·`stats`·`hair`에 싣습니다(안경 층이 필요 없으면 `--no-glasses-layer`). 머리 미리보기는 `face_draw.py preview <id> [--hairs a,b,...]`(Codex 1장으로 머리 6종, `work/<id>/preview/<머리>.jpg`). 고른 머리 판은 **같은 그림결 얼굴을 복사한 새 폴더**에서 `all <새 id> --hair <머리>`(사진이 없으면 닮음 판정은 건너뜁니다). 머리색 견본은 `face_draw.py tint <id>`. 결과 `briefs/그림-닮은러너-3차-결과.md` 5절.
- **닮음·그림결 판정은 Codex `gpt-6.3-astra` high**(`face_draw.py check`가 부릅니다. 모두 `--ephemeral`). `xhigh`는 쓰지 않습니다. `check.md` 끝 줄 `통과: 예|아니오`를 봅니다.
- `통과: 아니오`(**닮음 "하"**, **그림결 "하"**, **"성인 아님"** 가운데 하나)이면 **한 번만 다시 그립니다**(`face_draw.py all <id> --fresh`: 그림결 얼굴·머리·합성을 지우고 처음부터, 사진은 그대로). 그래도 안 되면 올리지 말고 **사진을 다시 받습니다**(이용자에게 새 사진을 보내 달라고 안내).
- **`push --force`는 몸이 다른 묶음을 올릴 때만, 이용자가 체형을 바꿔 달라고 한 때만** 씁니다. 평소에는 쓰지 않습니다.
- **(12-18 섞은 안) 그림 얼굴(`face-t5.png`)은 이용자가 닮은 러너를 지울 때까지 남깁니다**(본기지 결정, 동의 판 4). 그래서 올린 뒤에는 `drop`만 하고 `clean`은 하지 않습니다. `clean <id>`는 그 사람이 닮은 러너를 지웠을 때 부릅니다(사진 머리 폴더와 고른 머리 폴더 `<id>-h-*`를 함께 지움). 지금 문지기의 운영자 목록은 사진이 남은 사람만 보여 줘서, 지운 사람을 도구가 스스로 찾지 못합니다(`briefs/개발-닮은러너-섞은안-앱연결-결과.md` 결정 사항).
- **사진은 그림을 올린 뒤(`push` 뒤) 바로 지웁니다**(`drop`이 문지기와 이 PC의 `photo.jpg`를, `clean`이 처리 폴더 통째를 지웁니다). `all`은 사진을 지우지 않습니다(다시 그리기에 필요). 올리지 않고 끝낼 때(사진을 다시 받기로 한 때 등)는 `face_draw.py wipe <id>`로 이 PC 사진을 지우고 `drop`·`clean`을 부릅니다. 문지기에서도 늦어도 7일 안에 저절로 지워집니다.

## 하루 처리 순서

```powershell
$env:RUNEE_FACE_URL = 'https://<문지기 주소>'; $env:RUNEE_FACE_ADMIN = '<운영자 비밀값>'
node tools/face/face.mjs pull
python -I art/전신/도구/face_draw.py all <id>
#  → work/<id>/sheet.jpg 와 check.md 를 본다(사진은 열지 않는다). "통과: 아니오"면 all <id> --fresh 로 한 번 다시
python -I art/전신/도구/face_draw.py preview <id>   # 머리 미리보기 6장(섞은 안)
node tools/face/face.mjs push <id>      # 사진 머리 묶음에 미리보기가 없으면 work/<id>/preview/ 것을 실어 올린다
node tools/face/face.mjs drop <id>      # 사진 지우기(문지기 + 이 PC). 그림 얼굴은 남긴다
```

### 고른 머리 채우기 (섞은 안)

이용자가 앱의 "머리 모양"에서 안 그린 머리를 고르면 신청이 남습니다. 지금은 신청이 앱 안에만 있어서, 시범에서는 이용자가 운영자에게 고른 머리를 알려 줍니다(앱 안내 글도 그렇게 말합니다). 문지기가 신청을 받게 되면 `pull`이 주문서의 `hair`·`base`로 넘깁니다.

```powershell
node tools/face/face.mjs fill <id> <머리>           # work/<id>-h-<머리>/ 에 그림 얼굴·주문서(hair·base) 준비
python -I art/전신/도구/face_draw.py all <id>-h-<머리> --hair <머리>
node tools/face/face.mjs push <id> work/<id>-h-<머리>/<묶음>.face
```

이용자 앱은 받은 머리 묶음을 사진 머리 묶음 옆에 따로 두고 그 머리로 입습니다(머리마다 묶음 하나, 이미 그린 머리는 다시 그리지 않고 바꿉니다). 문지기에는 마지막에 올린 묶음 하나만 남으므로, 백업으로 새 폰에 옮긴 이용자는 마지막 묶음만 다시 받고 나머지 머리는 다시 신청합니다.

시범(문지기 없이 카톡으로 `.face`를 줄 때): 사진 머리 묶음에 미리보기를 실으려면 `node tools/face/face.mjs preview <폴더>`(그림 도구의 `pack`이 만든 묶음에는 미리보기가 없습니다).

한 사람 약 4~6분(마른 몸 Codex 그림 3장, 둥근 몸 5장). 하루 한두 번 돌립니다. 이용자 앱은 다음에 열 때(또는 "나를 닮은 러너" 화면을 열 때) 그림이 왔는지 묻고, 선물함에 한 줄이 뜹니다.

## 시험

- 앱: `cd app; node --test core/test/face.test.js core/test/face-mixed.test.js`(문지기 포함, 섞은 안)
- 섞은 안 화면 한 바퀴: `node tools/smoke/face-mixed.mjs`(앱 안 러너 그림으로 만든 시험 묶음) 또는 `--real <폴더>`(work 안 3차 묶음, 캡처도 git 밖)
- 끝까지 흐름: `node tools/smoke/face-flow.mjs --in <시험 그림 폴더>`(`tools/smoke/README.md`)
