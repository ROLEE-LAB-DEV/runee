# `app/run/` 검토 지적 중 작은 것 고치기

`tmp-codex/review.last.md`(검토 결과)를 읽고, 아래만 고친다. 고친 뒤 `node --preserve-symlinks --preserve-symlinks-main --test 'app/run/test/*.test.js'`를 통과시키고 각 고침에 시험을 하나씩 더한다. `app/run/` 밖은 고치지 않는다. 마지막 답변에 고친 것과 못 한 것을 적는다.
1. `lib/export.js` `suggestFileName`: 날짜·거리 뒤에 호출마다 다른 짧은 식별자(예 base36 4자리)를 붙인다. 장소·닉네임·좌표는 넣지 않는다. 기존 시험의 기대값을 맞게 고친다.
2. `lib/gpx.js`: `gpx/trk/trkseg/trkpt`와 `gpx/rte/rtept` 안의 점만 읽는다(`<metadata>` 안 좌표 무시). 없으면 기존 한국어 오류.
3. `index.js`·`lib/gpx.js`: GPX·CSV 파일은 읽기 전에 크기 5MB 초과면 "파일이 너무 커요(5MB 이하)" 안내, 점이 20000개를 넘으면 "점이 너무 많아요" 안내. 거리 계산이 한 번에 50km를 넘게 튀는 점은 기존 GPS 튐 규칙으로 처리되는지 확인.
4. `lib/mapstore.js`·`lib/osmcompact.js`·`index.js`: 가리기 설정을 바꾸거나 화면을 나가면 이미 진행 중인 지도 자료 요청이 **캐시 조회 뒤와 각 요청 직전에** 취소 신호(AbortSignal)를 확인해, 취소됐으면 네트워크 요청을 보내지 않는다. 시험 포함.
5. `lib/geo.js` `addRunOnce`와 `index.js`: store.set 뒤 다시 읽어 실제로 들어갔는지 확인하고, 아니면 `{added:false, error:'저장 공간이 부족해요…'}`를 돌려주고 화면에 쉬운 한국어 안내를 보인다(실패한 GPS 기록은 화면의 메모리에 남겨 "다시 저장" 버튼 제공).
6. `lib/osmcompact.js` `bboxForRoute`·`lib/mapdraw.js` `fitView`: 날짜변경선(경도 ±180)을 넘는 경로·너무 넓은 범위(요청 영역 면적 0.5도×0.5도 초과)는 요청하지 않고 지도 없이(격자) 그리도록 한다.
