먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 아래에서 말하는 캐릭터 모듈 약속은 `app/character/점검.md`의 10-5절·11-2절과 `app/character/index.js`·`options.js`에 있다. 새 아이템 id는 캐릭터 방 그림 이름과 같다(`shoes-1`, `top-1`, `acc-headband`, `acc-sunglasses`, `acc-cap`, `medal-5k` …).

# 고칠 파일: `app/screens/contests.js`(+css), `app/screens/settings.js`(+css)
## contests (디자인 점검 S10)
기록 대회 탭: 대회마다 같은 깃발 아이콘이 반복되는 것을 고친다. 열린(`status !== 'later'`, 곧 열려요 포함) 대회 중 첫 번째(그랑프리)는 포스터 그림 카드: 카드 배경 `app/assets/ui/poster-autumn-river.jpg`를 CSS `background`로(쉼표 대체값 `var(--grad-dawn)`, 위에 어두운 그라데이션, 흰 글자 제목·기간·거리·상태 배지), 누르면 상세. 나머지 `later` 대회는 한 묶음 접기(`<details>`/`<summary>` "나중에 열릴 대회 N개")에 모아 흐리게. 아이콘은 목록 줄에서 쓰지 말고 글 위주로.
## settings (디자인 점검 S14 + 알림 설명)
1. 카드 안 계층: 권한 이름 `--fs-15` 700, 설명 `rn-cap`, 상태는 오른쪽 `rn-badge`.
2. 새 섹션 "알림·성장 안내"(권한 안내 아래): "평소보다 많이 달렸을 때 알려 줘요(내 최근 기록과 견줘요)"를 스위치(`settings.loadNotices`, 기본 켜짐)로. 설명: "내 최근 기록만 기준으로 해요. 건강을 판단하지 않아요. 최근 기록이 쌓인 뒤부터 보여요." 의학적 표현 금지.
3. 알림·건강 권한은 첫 달리기를 본 뒤에 처음 묻는다는 기존 안내 문구를 유지한다.
끝나면 `node --input-type=module --check`로 문법을 본다.
