# 닮은 러너 문지기 (Cloudflare Workers + R2)

2026-12-16. 설계는 `design/A18-닮은러너-받기돌려주기.md`. **아직 Cloudflare에 아무것도 만들지 않았다.** 올리는 일은 대표 허락 뒤 본기지가 한다.

## 무엇을 하나

- 앱이 보낸 사진을 비공개 R2 칸(`runee-faces`)에 받는다. 칸에는 공개 주소를 켜지 않는다.
- 운영자가 만든 그림 묶음(`.face`)을 같은 칸에 두고, 그 사람의 앱이 "내 그림 코드"로만 받아 가게 한다.
- 보관함 이름은 코드 원문이 아니라 `SHA-256("runee-face:" + 코드)`다. 코드 원문은 어디에도 적지 않는다.
- 사진은 7일 뒤 지운다(R2 수명 규칙 `lifecycle.json` + 하루 한 번 `scheduled`). 그림은 이용자가 지우기 전까지 둔다.
- 길과 머리 칸은 `src/worker.js` 맨 위 설명에 있다.

## 파일

| 파일 | 내용 |
|---|---|
| `src/worker.js` | 문지기 코드. `app/core/face-key.js`(코드 꼴·해시)를 함께 묶어 올린다 |
| `src/memory-r2.js` | 시험용 R2 흉내(올리지 않는다) |
| `wrangler.toml.example` | 설정 견본. `wrangler.toml`로 복사해서 쓴다 |
| `lifecycle.json` | `photo/` 7일 자동 삭제 규칙 |
| `test/worker.test.js` | 시험(`node --test server/face-gate/test/worker.test.js`) |

이 PC에서 실제 Cloudflare 없이 돌려 보기: `node tools/face/local-gate.mjs` → 앱 주소 뒤 `?face=local`.

## 올리기 전에 대표가 할 일(순서대로)

1. **Cloudflare 계정 2단계 인증 켜기**(대표 몫).
2. **R2 켜기**(대시보드 › R2, 무료 한도 안: 저장 10GB·읽기 1천만 번/월). 결제 수단 등록을 묻는다.
3. 본기지에 "올려도 된다"고 알리기.

## 본기지가 올리는 순서(대표 허락 뒤)

```powershell
cd server/face-gate
copy wrangler.toml.example wrangler.toml   # routes에 쓸 주소를 넣는다(예: face.ronlee.kr)
npx wrangler r2 bucket create runee-faces
npx wrangler r2 bucket lifecycle set runee-faces --file lifecycle.json   # 명령 꼴은 올릴 때 npx wrangler r2 bucket lifecycle --help 로 다시 확인
npx wrangler secret put ADMIN_TOKEN        # 32자 넘는 무작위 값. 이 PC 밖 두 곳에 따로 적어 둔다
npx wrangler deploy
```

그다음:

- `app/core/face-config.js`의 `FACE_GATE_URL`에 주소를 넣고, 시범을 열 때 `FACE_ON`을 `true`로.
- 운영자 도구: `$env:RUNEE_FACE_URL='https://face.…'; $env:RUNEE_FACE_ADMIN='…'` 뒤 `node tools/face/face.mjs list`.
- 올린 뒤 확인: 공개 주소가 꺼져 있는지(R2 › 설정 › 공개 접근 "허용 안 함"), `GET /v1/result`에 코드 없이 부르면 401인지.

## 지킬 것

- `wrangler.toml`, 비밀값, 내려받은 사진을 git에 올리지 않는다.
- 로그에 코드·사진 내용을 남기지 않는다(문지기는 오류 글만 남긴다).
- 사진을 다른 곳(공개 저장소 Pages 등)에 두지 않는다.
