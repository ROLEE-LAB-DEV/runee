# 닮은 러너 운영 안내 (2026-12-16)

이용자가 보낸 사진으로 머리를 그려 돌려주는 운영자 도구입니다. 도구 설명은 `face.mjs` 맨 위, 그림 도구 설명은 `art/전신/도구/face_draw.py` 맨 위, 설계는 `design/A18-닮은러너-받기돌려주기.md`.

## 운영 규칙

- **사진은 Codex(OpenAI)만 봅니다. 운영자(Claude)는 사진을 열지 않습니다.** `photo.jpg`·`photo-1024.jpg`는 열지 않고, 검수판(`work/<id>/sheet.jpg`)과 `check.md`만 봅니다. 앱 동의 문구가 "운영자는 보통 사진을 열어 보지 않아요"라고 약속하니, 이용자가 그림이 잘못 나왔다고 문의한 때처럼 꼭 필요할 때만 열고 그 이유를 처리 기록에 남깁니다.
- **닮음 판정은 Codex `gpt-6.3-astra` high**(`face_draw.py check`가 부릅니다. 모두 `--ephemeral`). `xhigh`는 쓰지 않습니다.
- 판정이 **닮음 "하"** 거나 **"성인 아님"** 이면 같은 지시문으로 **한 번만 다시 그립니다**(`face_draw.py all <id>`를 다시, 이미 있는 머리를 지우고). 그래도 안 되면 올리지 말고 **사진을 다시 받습니다**(이용자에게 새 사진을 보내 달라고 안내).
- **`push --force`는 몸이 다른 묶음을 올릴 때만, 이용자가 체형을 바꿔 달라고 한 때만** 씁니다. 평소에는 쓰지 않습니다.
- 사진은 그림을 올린 뒤 바로 지웁니다(`drop`, `clean`). 문지기에서도 늦어도 7일 안에 저절로 지워집니다.

## 하루 처리 순서

```powershell
$env:RUNEE_FACE_URL = 'https://<문지기 주소>'; $env:RUNEE_FACE_ADMIN = '<운영자 비밀값>'
node tools/face/face.mjs pull
python -I art/전신/도구/face_draw.py all <id>
#  → work/<id>/sheet.jpg 와 check.md 를 본다(사진은 열지 않는다). 하·성인 아님이면 위 규칙대로
node tools/face/face.mjs push <id>
node tools/face/face.mjs drop <id>
node tools/face/face.mjs clean <id>
```

한 사람 약 5~6분. 하루 한두 번 돌립니다. 이용자 앱은 다음에 열 때(또는 "나를 닮은 러너" 화면을 열 때) 그림이 왔는지 묻고, 선물함에 한 줄이 뜹니다.

## 시험

- 앱: `cd app; node --test core/test/face.test.js`(문지기 포함)
- 끝까지 흐름: `node tools/smoke/face-flow.mjs --in <시험 그림 폴더>`(`tools/smoke/README.md`)
