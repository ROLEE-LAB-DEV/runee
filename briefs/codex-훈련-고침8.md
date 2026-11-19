# `app/run/` 고침 8차: 길이 없는 견본 기록에 견본 길 대신 쓰기

`app/run/index.js`(기록을 열 때 `run.route`를 쓰는 곳 전부: 지도, 재생, 구간 페이스, 오늘의 한 장면, 인증 미리보기·내보내기), `lib/geo.js`, `lib/gpx.js`, `samples/index.json`, `mapdata/index.json`, `app/run/점검.md`를 읽는다. `app/run/` 밖은 고치지 않는다. 끝나면 `node --preserve-symlinks --preserve-symlinks-main --test 'app/run/test/*.test.js'` 통과, 마지막 답변에 적는다. 앞서 한 것을 깨지 않는다.

## 요구
앱의 "몇 주 달린 사람" 견본 자료 기록(`source:'sample'`, `route`가 `null`, id가 `run-s01`~처럼 `sample-`로 시작하지 않는 것, 예 `run-s18` 5.2km)을 열면 지금은 "지도 없음"이다. **기록에 길이 없고 `source === 'sample'`이면** 거리가 가장 가까운 견본 길(`samples/index.json`의 강변 왕복 5km·공원 순환 3km·도심 10km)을 가져와(`samples/*.gpx|csv`를 `parseRouteFile`→`prepareRoute`) 미리 넣어 둔 동네 지도(mapdata) 위에 보여 준다. 지도·재생·구간 페이스·오늘의 한 장면·인증 미리보기·그림/영상/GIF 내보내기까지 그 길로 동작한다.
- 대체 길은 **메모리에서만** 쓴다(`store`의 기록은 바꾸지 않는다. `route:null` 그대로). 가까운 견본 선택은 `pickSampleRoute(distanceM, samples)` 순수 함수(거리 차이 절댓값이 가장 작은 것, 동률이면 목록 순서). 기록의 거리·시간(`distanceM`, `durationSec`)이 화면의 숫자로 우선하므로, 대체 길의 점별 `d`와 `t`를 `기록거리/견본거리`, `기록시간/견본시간` 비율로 늘려 맞춘다(구간 페이스·재생·카드의 숫자가 기록과 어긋나지 않게). 좌표는 바꾸지 않는다.
- 화면에 "견본 길" 배지(지도 왼쪽 위 또는 지도 아래 작은 줄, "견본 길이에요. 실제로 달린 길이 아니에요")를 표시한다. 인증 미리보기 위에도 한 줄로 알리고, **그림·영상·GIF 카드 안에는 작게 "견본 길"**을 넣는다(실제 경로로 오해되지 않게).
- **실제로 가져온 기록(`source` 가 'gpx'·'gps'·'health')에는 대체를 쓰지 않는다.** 길이 없는 실제 기록은 지금처럼 지도 없이 보여 준다. `sample-<슬러그>` id의 견본(이미 길이 있음)도 그대로.
- 지도 자료는 견본 길이 들어가는 `mapdata`가 자동으로 쓰이므로 인터넷 요청이 나가지 않는다(동의 단추 안 보임).
- 시험: `pickSampleRoute`(5.2→강변, 3.2→공원, 9.8→도심, 경계), 대체 길 비율 늘리기(마지막 점의 d·t가 기록과 같아짐), 실제 기록(source gpx)에는 대체가 안 일어남, 길이 있는 견본에는 대체가 안 일어남, 가리기 결과가 대체 길에도 적용됨(가려진 반경 안 점이 없음).
