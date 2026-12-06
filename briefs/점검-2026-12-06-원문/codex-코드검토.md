코드와 로컬 그림 파일을 읽기 전용으로 대조했습니다. 펫 미리보기, 모자 캐시, 대결 상대 외형, 옛 러너 코드 문제는 메모리에서 재현했습니다. 안드로이드 실기기와 배포 서버 상태는 확인하지 않았습니다.

- [높음] [app/screens/wardrobe.js:252](C:/Users/user/Documents/runee/app/screens/wardrobe.js:252) — 러너 A의 옷 그림을 받는 중에 창을 닫고, 그림이 이미 있는 러너 B를 고르면 A의 다운로드가 끝나는 순간 선택이 A로 되돌아갑니다. 체격·의상·머리 소품도 다운로드 뒤에 선택을 저장합니다 — 다운로드는 이어 가되 마지막 선택 요청만 저장하고, 꾸러미 정리는 그 선택이 저장된 뒤 실행하세요.
- [높음] [app/screens/onboarding.js:550](C:/Users/user/Documents/runee/app/screens/onboarding.js:550) — 한 벌 옷이나 모자를 착용한 채 설정의 **캐릭터 다시 만들기**에서 다른 인물로 저장하면, 새 인물의 꾸러미를 확인하지 않습니다. 꾸러미가 없는 폰에서는 장착 상태가 그대로인데 홈과 대결에서 기본 반팔이 나오거나 모자가 사라집니다 — 꾸미기와 같은 다운로드 확인을 거친 뒤 새 인물을 저장하세요.
- [높음] [app/screens/wardrobe.js:236](C:/Users/user/Documents/runee/app/screens/wardrobe.js:236) — 한 벌 옷을 입은 러너 A로 달리기를 저장한 뒤 B, C로 차례로 바꾸면 A의 꾸러미가 정리됩니다. 예전 인증을 다시 열면 `app/run/index.js:1514`가 당시 외형을 불러오지만, 그림이 빠져 기본 반팔 차림으로 미리 보거나 저장하게 됩니다 — 인증에서 참조하는 꾸러미를 보존하거나, 다시 열 때 필요한 그림을 받아야 저장할 수 있게 하세요.
- [보통] [app/run/lib/growth-moment.js:105](C:/Users/user/Documents/runee/app/run/lib/growth-moment.js:105) — 성장 연출은 색칠과 덧그림이 적용되기 전의 원본을 먼저 띄웁니다. 갈색 머리나 모자·번호표를 쓰면 그림이 준비되는 순간 색과 소품이 바뀝니다 — 완성된 외형을 준비해 한 번에 표시하고, 기다리는 동안에는 빈 자리를 쓰세요.
- [보통] [app/character/index.js:585](C:/Users/user/Documents/runee/app/character/index.js:585) — 꾸미기에서 반다나를 바꾸면 버튼의 선택 표시는 바뀌지만 위 미리보기에는 이전 반다나가 남습니다. `update()`가 받은 펫 옵션 대신 최초 렌더의 `o.petStage`와 `o.petWear`를 계속 읽습니다 — 서기와 달리기 모두 갱신된 옵션을 읽게 하세요.
- [보통] [app/character/index.js:140](C:/Users/user/Documents/runee/app/character/index.js:140) — 모자 파일을 한 번 읽지 못하면 모자 없는 합성 결과가 캐시에 남습니다. 모자 파일이 복구되거나 꾸러미 주소가 바뀌어도 같은 키를 쓰므로 계속 모자가 빠질 수 있습니다 — 키에 실제 덧그림 주소를 넣고, 덧그림 로딩에 실패한 합성은 캐시에서 빼세요.
- [보통] [app/game/lib/data.js:47](C:/Users/user/Documents/runee/app/game/lib/data.js:47) — 일반 대결 상대의 외형은 상대 ID 대신 이번 경기의 정렬 순번으로 정해집니다. 같은 `runner-0-0`이 시드 0에서는 마른 곱슬머리, 시드 1에서는 둥근 체형의 올림머리로 바뀌었습니다 — 고정 라이벌처럼 상대 ID에서 인물과 단계를 정하세요.
- [보통] [app/game/lib/ui.js:61](C:/Users/user/Documents/runee/app/game/lib/ui.js:61) — 대결 입장·결과의 초상화는 로딩이 0.6초를 넘기면 다른 인물의 3단계 실루엣을 띄웠다가 실제 모습으로 바꿉니다. 메달 획득 연출도 같은 자리 그림을 씁니다 — 사람 모양 없는 자리 표시를 쓰거나 같은 인물의 그림을 먼저 준비하세요. [메달 연출 코드](C:/Users/user/Documents/runee/app/game/lib/medal-moment.js:19)
- [보통] [app/screens/pet-meet.js:27](C:/Users/user/Documents/runee/app/screens/pet-meet.js:27) — 아기 코기에게 반다나를 채우고 꾸미기의 **함께 달리는 친구**나 상세 화면을 열면, 같은 이름 아래 다 큰 코기의 기본 차림이 나옵니다. 두 화면이 `stage: 3`으로 고정된 그림 함수를 씁니다 — 이미 만난 펫에는 저장된 성장 단계와 현재 소품을 넘기세요.
- [보통] [app/screens/wardrobe.js:729](C:/Users/user/Documents/runee/app/screens/wardrobe.js:729) — 시바나 말티즈처럼 소품 그림이 없는 품종도 반다나를 장착할 수 있고 선택 표시까지 뜹니다. 그림에서는 그 품종의 `wears`가 비어 있어 반다나가 무시됩니다 — 현재 품종이 지원하는 소품만 장착할 수 있게 하세요. [품종별 그림 옵션](C:/Users/user/Documents/runee/app/character/index.js:352)
- [보통] [app/run/index.js:1424](C:/Users/user/Documents/runee/app/run/index.js:1424) — 서로 다른 기록에 사진을 넣고 인증 편집기를 닫으면 사진 캔버스나 비트맵이 기록별 `Map`에 계속 남습니다. 기록을 삭제해도 그 사진은 세션에 남습니다 — 초안 수나 이미지 용량에 상한을 두고, 기록 삭제나 초안 정리 때 이미지를 해제하세요.
- [보통] [app/character/index.js:97](C:/Users/user/Documents/runee/app/character/index.js:97) — 꾸미기에서 여러 인물과 옷을 둘러보면 원본 그림·마스크·덧그림을 담은 `Image`가 화면을 떠난 뒤에도 계속 캐시에 남습니다. 48개 상한은 합성 캐시에만 적용됩니다 — 원본 캐시에도 개수나 용량 상한을 두세요.
- [낮음] [app/run/index.js:2617](C:/Users/user/Documents/runee/app/run/index.js:2617) — 달리는 강아지가 있으면 인증 화면을 열기만 해도 숨겨진 저장 진행 영역에서 펫 애니메이션 타이머가 돕니다. 저장을 마쳐도 화면을 나갈 때까지 계속 돕니다 — 내보내기를 시작할 때 미리보기를 만들고, 완료·취소 때 제거하세요.
- [낮음] [app/run/lib/export.js:158](C:/Users/user/Documents/runee/app/run/lib/export.js:158) — 느린 폰에서 GIF를 만들다 취소하거나 화면을 떠나면, 워커의 프레임 응답이나 인코딩 완료를 기다리는 동안 작업이 계속됩니다 — 취소 신호를 워커에도 연결해 기다리는 프라미스를 종료하고 워커를 바로 닫으세요.
- [낮음] [app/screens/shop.js:110](C:/Users/user/Documents/runee/app/screens/shop.js:110) — 보유한 인증 틀의 미리보기에서 견본 길이 로딩되는 동안 **내 기록으로 보기**를 누르면, 늦게 도착한 견본이 내 기록 그림을 덮을 수 있습니다. 설명은 계속 내 기록이라고 표시됩니다 — 임시 캔버스에 그리고 마지막 요청의 그림과 설명만 반영하세요.
- [낮음] [app/screens/friends.js:76](C:/Users/user/Documents/runee/app/screens/friends.js:76) — 개발판에서 친선전을 켜고, `look.person`이 없는 옛 저장 자료로 러너 코드를 만들면 받는 쪽에서 다른 인물을 고릅니다. 마른 여성형 땋은 머리가 마른 남성형 올림머리로 바뀌었습니다. **내 모습 고정**을 써도 코드에는 실제 성장 단계가 들어갑니다 — 코드에는 `personOf()`로 확정한 ID와 화면에 쓰는 외형 단계를 넣으세요.

타겟 점검은 달린 직후 만든 인증을 공유하는 생활 러너에게 실제로 다른 차림이 담기는 문제를 우선했습니다.

**확인했지만 문제없던 곳**

- 로컬 파일 기준 32명 × 5단계 × 서기·달리기 × 기본복·옷 6벌, 총 2,240가지의 그림 경로가 모두 존재했습니다. 달리기 추가 컷 320개의 자료와 파일도 일치했습니다.
- `m`, `w`는 현행 인물 ID입니다. 교체된 옛 ID는 `MOVED`로 이어지고, 32명 모두 체격을 바꿨다가 돌아오면 원래 인물로 돌아왔습니다.
- 일반 렌더의 요청 번호는 늦게 끝난 옛 그림이 새 그림을 덮는 것을 막습니다. 달리기 지도 재생과 라이브 지도도 화면을 떠날 때 예약된 프레임을 정리합니다.