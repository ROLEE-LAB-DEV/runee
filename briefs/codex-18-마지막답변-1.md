[runee 시제품 열기](<C:/Users/user/AppData/Roaming/Claude/scratch-workspaces/cc19c32e-9d5e-4613-941b-dcadbbd1b9a8/f62108ea-a00d-4e5f-be84-defcf48fa9c1/scratch-2026-11-17-0d3dbc/prototype/app/index.html>)

`index.html`을 더블클릭해 **홈 → 새 기록 도착 → 성장 보고**를 눌러 볼 수 있게 만들었습니다. 성장 보고에는 다시 보기와 몸 변화 표현 스위치를 넣었습니다. 나머지 화면은 탭과 바로가기에서 열 수 있는 준비 중 안내로 연결했습니다.

**만든 파일**

- `index.html`, `css/style.css`, `data.js`
- `js/core.js`, `js/screens-1.js`, `js/screens-2.js`, `js/screens-3.js`
- `_tools/prep_assets.py`

**그림 13개**

- 캐릭터 · `char-stage1.png`, `char-stage3.png`, `char-stage5.png`
- 다른 러너 · `rival-1.png`, `rival-2.png`, `rival-3.png`, `rival-4.png`
- 장비 · `item-shoe.png`, `item-jacket.png`, `item-shoe-logo.png`
- 인증 견본 · `cert-story.png`, `cert-feed.png`, `cert-sticker.png`

지정된 원본 중 없음 항목은 0개입니다. 외형 2·4단계는 가까운 단계 그림을 사용합니다. 일부 캐릭터의 발밑에는 원본 그림자가 얇게 남아 있습니다.

**영상**은 `tools/minimap/`에서 찾았습니다. 폭 540px GIF 4개를 `story.gif`, `story-2.gif`, `story-3.gif`, `story-4.gif`로 복사했습니다. `story.mp4` 5개는 모두 폭 1080px여서 복사 대상에서 제외했습니다. `tools/card/견본/`에는 영상이 없었습니다.

자바스크립트 5개 파일의 `node --check`와 PNG 13개의 크기 확인을 마쳤습니다. 투명 배경이 필요한 캐릭터·장비 PNG 10개의 투명도도 확인했습니다. 막힌 곳은 없으며 브라우저 시험은 감독자 검수로 남겼습니다. `prototype/app/` 밖의 파일은 수정하지 않았고, 사용자 사진 원본 폴더는 열지 않았습니다.