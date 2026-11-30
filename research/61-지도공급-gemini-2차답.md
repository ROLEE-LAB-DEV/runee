# 61 지도 공급 — Gemini 2차 답

> **작성일:** 2026-11-29 (모든 공식 자료 재확인일: 2026-11-29)  
> **검토 대상:** [round2-question.md](61-지도공급-삼자논의-2차질문.md), [question.md](61-지도공급-삼자논의-질문.md), [answer-claude.md](61-지도공급-claude-1차답.md), [answer-codex.md](61-지도공급-codex-1차답.md), [answer-gemini.md](61-지도공급-gemini-1차답.md)  
> **대조 코드:** [osmcompact.js](../app/run/lib/osmcompact.js), [mapstore.js](../app/run/lib/mapstore.js), [mapdraw.js](../app/run/lib/mapdraw.js), [map-consent.js](../app/run/lib/map-consent.js), [mapdata-index.json](../app/run/mapdata/index.json)

---

## 핵심 결론부터

**본기지의 신규 실측 4가지와 공식 문서 재확인을 반영해, 내 1차 답(R2 + Pages Function 주 공급)을 철회하고 수정안을 제안한다.**

**최종 추천 한 줄: “GitHub Actions에서 만든 경량 OpenMapTiles(쓰는 층만 남긴 벡터 타일)를 z13 묶음으로 포장해 새 Cloudflare Pages 무료 정적 창고(한국 주 공급·무카드·요청 무제한)에 올리고, 한국 밖 여행지는 OpenFreeMap(같은 OpenMapTiles 형식)을 자동 예비로 연결하며, 앱은 순수 JS 해독기 하나만 쓴다.”**

- **왜 1차 답을 바꿨는가:**
  1. **내 1차 답의 치명적 기술 오류와 과잉 설계를 인정한다.** Cloudflare Workers/Pages Functions의 캐시 API(`caches.default.put`)는 바이트 구간 응답(`206 Partial Content`)을 저장하지 못하고, 표준 CDN도 512MB 초과 파일은 캐시하지 않는다. 1차 답처럼 클라이언트에서 `.pmtiles`로 직접 `Range: 206`을 쏘면 엣지 캐시가 안 먹고 매 요청마다 일 10만 회 한도인 Function과 R2를 때린다. 게다가 R2는 무료 구간이라도 신용카드 등록이 필수다.
  2. **신규 실측이 “경량 OpenMapTiles + Cloudflare Pages 정적 묶음”의 압도적 우위를 증명했다.** 서울 종로 z14 3×3 실측에서 OpenFreeMap 원본은 gzip **2.67MB**이지만 **67%가 앱이 쓰지 않는 `poi`(상점·시설 점) 층**이었고, 앱이 쓰는 층만 남기면 **0.92MB(34%)**로 줄었다. 불필요한 다국어·3D 속성까지 덜어낸 경량 OpenMapTiles를 **GitHub Actions**(말레이시아 12KB/s 회선 우회)에서 만들어 **z13 2×2 묶음 정적 파일(한국 전체 1만 파일 미만)**로 새 Cloudflare Pages 프로젝트에 올리면, **카드 등록 0 · 현금 0원 · 정적 요청 무제한 · 자동 CDN 캐시 · 한국과 해외가 100% 같은 OpenMapTiles 해독기 1개 공유**가 동시에 달성된다.
  3. **셋 중 어디에 가장 가까운가:** **Gemini 1차 답(GitHub Actions 빌드 + OpenMapTiles 단일 스키마 + OpenFreeMap 자동 예비 + 차집합 요청 금지)의 뼈대에, Claude 1차 답(한국은 Pages 무료 정적 z13 묶음 + 넓은 길 z12·z10 + 비차단 표시)의 배포 방식을 결합하고, Codex 1차 답(한강 섬 구멍·카드 여백 적중·개인정보 제28조의8 5대 고지·자동 프라이버시 테스트)의 품질·법무 안전장치를 얹은 절충안**이다. 배포 구조만 놓고 보면 Claude와 Gemini의 정확히 중간에 위치한다.

> **전문 용어 풀이(이 글에서 처음 나오는 말)**  
> - **벡터 타일(MVT, Mapbox Vector Tile):** 완성된 그림(PNG)이 아니라 도로·강·건물·지명의 좌표와 속성을 바둑판 칸(확대 단계 `z`, 가로 `x`, 세로 `y`)마다 압축해 담은 이진 파일.  
> - **스키마(Schema):** 벡터 타일 안에서 층 이름(예: `water`, `transportation`)과 속성 이름(예: `name:ko`)을 어떻게 붙일지 정한 약속. 대표 규격으로 OpenMapTiles(CC-BY 4.0)와 Shortbread(CC0)가 있다.  
> - **PMTiles:** 수많은 타일을 파일 하나로 묶어 HTTP `Range` 요청(필요한 바이트 구간만 읽기)으로 꺼내 쓰는 단일 파일 형식.  
> - **S2 9단계 칸:** 구글이 만든 구면 격자 체계(S2 Geometry)의 9단계 분할 칸(공식 면적 약 196~408km²).  
> - **캐시 차집합 요청:** 폰 캐시에 9칸 중 7칸이 이미 있을 때 모자란 2칸만 서버에 추가로 묻는 방식. 서버가 이전 9칸과 새 2칸을 대조해 이동 방향과 경계를 역산할 위험이 있다.

---

## 1. 다른 두 답(Claude·Codex)의 사실 오류와 근거가 약한 주장

### 1-1. Claude 1차 답([answer-claude.md](61-지도공급-claude-1차답.md))의 오류·약점

| # | 항목 | Claude 주장 | 공식 확인·코드 대조 결과 (2026-11-29) |
| :-: | :--- | :--- | :--- |
| 1 | **Overpass.ch 무료 상업 이용 오류** (약관) | 표 #2(32행): `Overpass.ch 무료 월 1만 회·분당 30회`의 쓰임새 허용(상업 이용 포함)을 `됨`으로 표기. | **틀림.** 공식 요금표(`https://overpass.ch/pricing`)상 Free 플랜은 평가·프로토타입·개인·교육·비영리 전용이며 **상업 이용 불가**다. 상업 앱은 Starter(**$25/월 + 세금**, 월 10만 회, 동시 2개)부터 허용된다(Codex가 정확함). |
| 2 | **Geofabrik 한국 Shortbread 로컬 가공·월 1회 갱신 전제 붕괴** (신규 실측·공식 문서) | 결론·4장·7장: 이 PC의 Node 24로 Geofabrik Shortbread MBTiles 458MB를 직접 내려받아 가공하고 "월 1회 갱신 절차"를 둠. | **실행 불가 + 근거 약함.** ① 신규 실측(사실 2)에서 이 PC(말레이시아)→유럽 서버 속도가 **12~13KB/s**(약 10시간, 두 번 중단)로 로컬 다운로드가 막혔다. ② Geofabrik 공식 안내(`https://download.geofabrik.de/asia/south-korea.html`)상 Shortbread MBTiles는 `experimental`이며 일일 PBF와 달리 **정기 갱신이 보장되지 않는 비정기 시험 파일**이다. |
| 3 | **Shortbread 1.0의 한국어(`name:ko`) 한계 미고려** (스키마) | 49행: Shortbread와 OpenMapTiles 둘 다 앱 층으로 옮길 수 있고, 해외 2차로 VersaTiles(Shortbread)를 씀. | **근거 약함.** Shortbread Schema 1.0(`https://shortbread-tiles.org/schema/1.0/`)의 `place_labels`·`water_polygons_labels` 등은 기본 `name`·`name_en`·`name_de`만 정의하며, 일반 다국어(`name_ko` 등) 규칙은 **Schema 1.1**(`https://shortbread-tiles.org/schema/1.1/`)부터 도입되었다. 한국 내부는 `name`이 한국어지만 해외 여행지(도쿄·파리·KL)에서 Shortbread 1.0 기반 타일을 쓰면 한국어 지명이 빠질 수 있다. |
| 4 | **Stadia Maps 10만 명 월 $44 계산의 조건 누락** (요금) | 60행: 월 180만 장 가정 시 10만 명 비용을 약 $44로 계산. | **조건 누락.** Stadia 공식 가격표(`https://stadiamaps.com/pricing/`)상 Starter($20/월, 100만 크레딧) 초과 단가가 1천당 $0.03인 것은 맞으나, 기본 정책은 **하드 캡(한도 소진 시 HTTP 429 차단)**이며 대시보드에서 **초과 과금(opt-in scaling)을 별도로 켜야** 한다. |
| 5 | **Google Maps "모바일 SDK 무료" 오해 소지** (요금) | 44행: "구글 모바일 SDK 무료, 정적 지도 월 1만 뒤 $2, 타일 API 월 10만 뒤 $0.6". | **맥락 부적합.** 이 앱은 네이티브 SDK가 아니라 **Capacitor 웹뷰(순수 JS)**이므로 무료 네이티브 모바일 SDK 대상이 아니다. 웹에서 쓰면 Dynamic Maps(월 1만 무료 뒤 **$7/1,000건**) 또는 Static Maps(월 1만 무료 뒤 **$2/1,000건**) 과금 대상이다(`https://developers.google.com/maps/billing-and-pricing/pricing`). |
| 6 | **VersaTiles 상업 기부 기대치 축소 표현** (약관) | 35·58행: "상업도 무료, 많이 쓰면 후원", "익명 처리한 IP 4주, 앱에서 쓰면 알려 달라". | **일부 축소·일부 미확인.** VersaTiles 공식 사이트(`https://versatiles.org/`)는 상업 이용자가 상용 지도 대신 쓸 경우 단순 선택 후원이 아니라 **"절감액의 20% 기부(donate 20% of what you save)"**를 명시적으로 기대하며, `tiles.versatiles.org`는 SLA 없는 데모 서버다(`https://docs.versatiles.org/guides/use_tiles_versatiles_org.html`). 익명 IP 4주 보관·앱 사전 알림 원문 세부 문구는 검색 요약만으로 전문 대조를 **확인 못 함**(익명화 IP 로깅 원칙 자체는 확인됨). |
| 7 | **코드 결함 2건과 캐시 차집합 위치 누출 간과** (코드·위치) | 4-2장(115·117행)·6장(156행): `mapdraw.js`는 테두리와 `ATTRIBUTION`만 고치면 되며, `mapstore.js`는 칸 단위 저장 후 "한 번 받은 칸은 다시 묻지 않는다". | **위험 누락.** ① [mapdraw.js](../app/run/lib/mapdraw.js#L262)의 `traceGeometry`는 모든 다각형 링의 감는 방향을 통일해, MVT 내부 구멍(한강 여의도·선유도 같은 섬)을 물로 덮어 버린다. ② [mapdraw.js](../app/run/lib/mapdraw.js#L60)의 `fitView`는 `bboxForRoute(points)` 실패 시 `gridOnly: true`를 강제해 z10 넓은 길·날짜변경선 경로에서 지도가 아예 숨겨진다. ③ 단순 칸 단위 캐시에서 겹치지 않는 **모자란 2~3칸만 추가 요청**하면 서버가 어제·오늘 요청의 차집합으로 이동 방향을 역산한다. |

### 1-2. Codex 1차 답([answer-codex.md](61-지도공급-codex-1차답.md))의 오류·약점

| # | 항목 | Codex 주장 | 공식 확인·코드 대조 결과 (2026-11-29) |
| :-: | :--- | :--- | :--- |
| 1 | **이 PC에서 한국(280MB) + 말레이시아권(242MB) PBF 로컬 가공** (신규 실측) | 43·114·121행: 이 PC에서 한국·말레이시아 PBF를 한 지역씩 받아 가공. | **실행 불가.** 신규 실측(사실 2)에서 유럽 Geofabrik 서버 다운로드 속도가 **12~13KB/s**다. 한국 PBF 280MB만 받아도 6시간 이상 걸리고 중단된다. 게다가 이 PC는 여유 RAM 2~4GB에 새 도구 설치 제약까지 있어 12월 첫 주 일정이 막힌다. |
| 2 | **OpenFreeMap 50MB 제한과 S2 9단계(196~408km²) 고정 구역의 충돌** (신규 실측·약관) | 47·90·91행: OpenFreeMap 오프라인 약관(1회 3,000타일·**50MB 이하**, 동시 4요청)을 지키면서, 요청 단위는 S2 9단계(196~408km², 폭 8km 이상) + 10km 코스·여백 둘레로 고정. | **신규 실측과 충돌.** 사실 1에서 서울 종로 z14 3×3(약 34km²)이 OpenFreeMap에서 **gzip 2.67MB**(최대 531KB/장)였다. S2 9단계 + 고정 둘레는 면적이 300~500km²(종로 3×3의 **9~15배**)이므로, 도심권 1회 받기가 **약 90~150타일, gzip 25~50MB+**(`[추정]`)에 달한다. OpenFreeMap 50MB 상한에 걸리거나 동시 4요청·장당 0.6초 기준으로 **15~25초 이상 대기**가 발생해 생활 러너 UX(1~3분 내 인증)와 충돌한다. |
| 3 | **전국 기본지도 30MB 앱 동봉 시 `mapstore.js` 메모리 폭발 간과** (코드) | 43·127행: 한국 전국 기본지도(압축 30MB 이하 목표)를 앱에 동봉하고 기존 견본 로더(`mapstore.js`)를 확장. | **코드 구조와 충돌.** [mapstore.js](../app/run/lib/mapstore.js#L137-L142)의 `readJson`은 JSON 파일 전체를 한 번에 메모리에 올린다. 질문서 실측(gzip 약 1/4.5) 기준 압축 30MB JSON은 해제 시 **약 135MB 문자열 + 수백 MB JS 객체**가 되어 중저가 안드로이드 웹뷰에서 메모리 초과(OOM)가 난다. 전국 기본지도를 동봉하더라도 결국 칸 단위로 쪼개 부분 읽기 해야 하며, 단순 견본 로더 확장으로 끝나지 않는다. |
| 4 | **MapTiler 비용 계산의 내부 자(尺) 불일치** (요금 계산) | 2장(24·30행)에서 저장 가능 지도는 75% 재사용(월 3회 새 팩)을 공통 자로 삼고 #3 `overpass.ch`에 적용했으나, #13 MapTiler(52행)는 10만 명 비용을 **$675**로 산출. | **계산 불일치.** $675는 월 3회가 아니라 **월 12회 전체(캐시 0%)** 기준(`10만×12×4 = 480만 요청`, 초과 430만 × $0.15/1천 + $30 = $675)이다. 바로 앞 줄에 MapTiler가 개인 임시 캐시를 허용한다고 적었으므로 2장의 공통 자(75% 재사용)를 적용하면 120만 요청(약 $135)이 맞다(`https://www.maptiler.com/cloud/pricing/`, `https://www.maptiler.com/terms/cloud/`). |
| 5 | **개인정보 보호법 제28조의8 제1항 제3호(처리위탁·보관) 누락** (법) | 106행: 제28조의8을 별도 동의 근거 국외 이전(5대 고지 항목) 중심으로만 서술. | **불완전한 법령 적용.** 공식 법령(`https://www.law.go.kr/법령/개인정보보호법` 제28조의8)은 제1항 제1호(별도 동의) 외에도 **제1항 제3호(계약 체결·이행을 위한 처리위탁·보관 시 제2항 고지 사항을 개인정보 처리방침에 공개하면 별도 동의 면제)**를 둔다. Cloudflare 같은 우리 창고 수탁자와 OpenFreeMap 같은 제3자를 구분하지 않았다(Claude가 더 균형 잡힘). |
| 6 | **`mapdraw.js` 끝부분 미열람으로 기존 장치 누락** (코드) | 18행: 도구 오류로 `mapdraw.js` 끝부분을 읽지 못함. | [mapdraw.js](../app/run/lib/mapdraw.js#L835)의 `mapOpacity`(지도를 비차단으로 나중에 페이드인할 수 있는 기존 장치)와 [mapdraw.js](../app/run/lib/mapdraw.js#L879)의 고정 상수 `ATTRIBUTION`을 놓쳤다. |

*(※ 확인 결과 Codex가 맞았던 중요 사실: ① 카카오 DevTalk 152340번·152815번의 2026-10-23 공식 영상·캡처 답변 실존 확인, ② 2026년 2월 구글 1:5,000 고정밀 지도 조건부 승인 및 2026년 11월 13일 이행 점검 확인, ③ 행정안전부 도로명주소 전자지도 11종·이용목적 심사 확인, ④ Google Play 신규 개인 계정 12명·14일 연속 비공개 시험 요건 확인, ⑤ Cloudflare 부분 CNAME이 Business/Enterprise 전용임을 정확히 확인.)*

---

## 2. 다른 답에만 있고 내(Gemini) 1차 답에 없던 길·위험·사실

| 출처 | 내 1차 답에 없던 내용 | 수용 여부 | 까닭 |
| :---: | :--- | :---: | :--- |
| **Claude** | **Cloudflare Pages 무료 정적 요청 무제한 + 무카드 z13 묶음 창고** | **전면 수용** (방식 개량) | R2의 카드 등록·Pages Function 일 10만 한도·`206` 캐시 불가 문제를 한 번에 해결한다. 단, Claude의 `compact v1` JSON 대신 **경량 OpenMapTiles MVT 4장 묶음**으로 올려 스키마를 하나로 통일한다. |
| **Claude** | **`mapdraw.js`의 `mpp` 기준에 맞춘 넓은 길 다중 줌(z14 / z12 / z10)** | **전면 수용** | [mapdraw.js](../app/run/lib/mapdraw.js#L294)와 [308행](../app/run/lib/mapdraw.js#L308)이 `mpp > 3`일 때 건물·샛길을 그리지 않는다. 장거리 달리기에 z12·z10을 쓰면 전송량과 파싱 시간이 극적으로 준다. |
| **Claude** | **`mapOpacity`를 이용한 "길·캐릭터 먼저, 지도 나중" 비차단 로딩 + 8초 상한** | **전면 수용** | 뛰고 1~3분 안에 공유하는 생활 러너 UX에 핵심적이다. 기존 [mapdraw.js](../app/run/lib/mapdraw.js#L835) 코드를 살릴 수 있다. |
| **Claude** | **`mapdraw.js`의 `ATTRIBUTION` 하드코딩 발견 + OpenMapTiles CC-BY 4.0 의무 표기 + 제28조의8 제1항 제3호(처리위탁) 구분** | **전면 수용** | OpenMapTiles 스키마는 CC-BY 4.0이라 `© OpenMapTiles`가 권장이 아니라 의무다. 지도 원천마다 출처 문구를 동적으로 바꿔 그려야 한다. |
| **Codex** | **`mapstore.js`의 두 결함: ① 경로 `bounds`만 검사해 카드 여백이 잘릴 수 있음, ② 동봉 기본지도가 우선 반환되면 상세지도를 영영 안 받음** | **전면 수용** | [mapstore.js](../app/run/lib/mapstore.js#L256-L277)을 대조하니 실제 결함이다. 캐시 적중 판정은 경로가 아니라 **카드 여백까지 포함한 필요 범위**로 고쳐야 한다. |
| **Codex** | **실제 카드 검수 위험: 한강의 섬(다각형 구멍)·공원 안 호수·긴 다리·경계 양쪽 도로명** | **전면 수용** | [mapdraw.js](../app/run/lib/mapdraw.js#L262)가 모든 폴리곤 링의 감는 방향을 강제 통일하는 것을 코드로 재확인했다. MVT 구멍(섬) 처리를 안 하면 여의도·선유도가 물로 덮인다. |
| **Codex** | **개인정보 보호법 제28조의8 제2항의 법정 5대 고지 항목 + 수탁자 로그 국가/보존기간 미확인 경고** | **전면 수용** | 단순히 "받는 곳·나라" 두 칸이 아니라 이전 항목·국가/시기/방법·수령자 명칭/연락처·목적/보유기간·거부 방법/절차/효과 5가지를 모두 채워야 적법하다. |
| **Codex** | **로컬 가짜 공급자로 위치 노출 자동 테스트(위도 0·37.5·60·80도·날짜변경선·카드 비율) + Play 12명 14일 시험 요건** | **전면 수용** | 프라이버시 규칙이 깨지지 않았는지 매 배포 전 자동 검증하는 가장 값싼 장치다. |
| **Codex** | **새 후보 길: Natural Earth 세계 개요도 동봉(퍼블릭 도메인), 행안부 도로명주소 전자지도, 유료 Overpass.ch, 카카오맵 2026-10-23 영상 답변** | **부분 수용** (Natural Earth만 2월 이후 보험) | Natural Earth 초경량 개요도(1~2MB 수준)는 오프라인 최종 격자 카드의 품격을 올리는 안전한 보험이다. 행안부 전자지도(심사·반출 변수)·Overpass.ch(동시 2개 제한)·카카오맵(해외 불가·게임풍 포기)은 주 경로로 불채택. |
| **Claude** | **VersaTiles 자동 2차 폴백 + Shortbread/OpenMapTiles 이중 변환기** | **거절** | 스키마를 2벌 유지할 이유가 없고, VersaTiles는 SLA 없는 데모 서버이며 상업 시 절감액 20% 기부를 요구한다. |
| **Codex** | **한국 기본지도 30MB 앱 동봉 + S2 9단계(196~408km²) + OpenFreeMap 수동 여행 팩 한정** | **거절** | 30MB 동봉은 메모리·앱 크기 부담이 크고, S2 9단계는 실측상 도심 25~50MB+로 너무 무거우며, 수동 여행 팩만 허용하면 갑작스런 출장·여행 달리기의 지도 누락(기준 ②)이 커진다. |

---

## 3. 세 답의 추론 약점 (판단 기준 1~8 순서 대조)

질문서의 판단 기준 순서는 엄격하다: **① 1월 시험 전 완성 → ② 지도 빠짐 없음(한국+여행지) → ③ 위치 노출(지구 어디서나) → ④ 현금 0원 → ⑤ 코드 살림 → ⑥ 해외판 재사용 → ⑦ 규모 확장 → ⑧ 허가·약관·법**.

1. **Claude의 추론 약점 — “이중 스키마 + 로컬 가공”으로 ①(1월 일정)과 ③(위치 노출)에 구멍:**
   - 한국 창고는 Shortbread→`compact v1` JSON, 해외는 OpenFreeMap(OpenMapTiles) + VersaTiles(Shortbread)로 **데이터 형식·스키마를 3갈래로 쪼개** 12월 3주 일정(기준 ①)에 불필요한 구현·검수 복잡도를 얹었다. 게다가 이 PC 로컬 가공을 전제했다가 말레이시아 12KB/s 회선 실측으로 핵심 파이프라인이 막혔다.
   - 기준 ③(위치 노출)에서도 z13 묶음(3.9km)으로 단일 요청은 넓혔지만, 칸 단위 캐시에서 **모자란 칸만 따로 요청하는 차집합 누출**을 간과했다.
2. **Codex의 추론 약점 — 기준 ③(위치 노출)을 ②(지도 빠짐 없음)·⑥(해외판)보다 위에 둔 우선순위 역전:**
   - Codex는 외부 요청 0건(동봉)과 S2 9단계(200~400km²)라는 극단적 위치 보호를 최우선으로 밀어붙인 결과, **②(예고 없는 국내 낯선 도시·해외 여행지 상세지도 즉시 표시)**와 **⑥(해외판 확장 시 수작업 팩 제작 없는 자동화)**를 크게 희생했다.
   - 또한 S2 9단계의 실제 데이터 크기(실측 환산 시 서울 OpenFreeMap 25~50MB+, 자체 `compact`도 수~십수 MB)와 저사양 폰 JSON 메모리 압박을 과소평가해, 타겟의 핵심 순간(“뛰고 1~3분 안에 즉시 공유”)을 해칠 위험을 작게 봤다.
3. **Gemini(내 1차 답)의 추론 약점 — ④(현금 0원·무카드)·①(1월 완성)보다 ⑥·⑦(10만 명 글로벌)을 앞세운 과잉 설계:**
   - 당장 12명 비공개 시험과 2월 한국 출시에는 카드 등록도 Function도 필요 없는 Pages 정적 배포가 훨씬 단순하고 튼튼한데, 처음부터 R2(카드 필수) + Pages Functions(일 10만 한도) + 클라이언트 PMTiles 리더까지 얹어 1월 일정과 운영 변수를 불필요하게 키웠다.
   - 결정적으로 **Pages Function의 `Range: 206` 엣지 캐시 불가**라는 플랫폼 제약을 놓쳤고, OpenFreeMap 서울 3×3 실측 크기(2.67MB, 건물 25,306개)와 저가폰 파싱 부하를 과소평가했다.

---

## 4. 내(Gemini) 1차 답에서 고칠 것 (틀린 사실 정정 · 바꾼 생각)

고집하지 않고 틀린 것은 명확히 정정한다.

### 4-1. 틀렸거나 부정확했던 사실 5가지
1. **OpenFreeMap 서울 3×3 용량 추정 실패:** 1차 답(60행)에 `300~600KB`로 적었으나 본기지 실측은 **gzip 2.67MB**(최대 칸 531KB), 앱이 쓰는 층만 남겨도 **0.92MB**(최대 칸 145KB)다. 4.5~9배 과소추정했다.
2. **OpenFreeMap 약관 주소·서버 위치·출처 표기 오류:**
   - 약관 주소는 `/terms/`(1차 답 93행)가 아니라 **`https://openfreemap.org/tos/`**다.
   - `https://openfreemap.org/privacy/`에는 **서버 위치가 적혀 있지 않으며**(신규 사실 4), 실제 말레이시아 응답도 Cloudflare 캐시(`Server: cloudflare`)에서 왔다(신규 사실 1). 1차 답(88·425행)처럼 처리방침에 `서버 독일·EU`라고 단정해 적으면 사실과 어긋난다.
   - `© OpenMapTiles`는 "권장"(1차 답 86행)이 아니라 OpenMapTiles 스키마의 **CC-BY 4.0 의무 표기**다(`https://openmaptiles.org/`, `https://openfreemap.org/`). OpenFreeMap TileJSON도 `"OpenFreeMap © OpenMapTiles Data from OpenStreetMap"`을 요구하며, 생략 가능한 것은 `OpenFreeMap`뿐이다. [mapdraw.js](../app/run/lib/mapdraw.js#L10)의 고정 `ATTRIBUTION`을 동적으로 바꾸는 수정 항목도 1차 답에서 빠뜨렸다.
3. **Cloudflare Pages Functions `Range: 206` 엣지 캐시 설계 오류:**
   - 1차 답(331·374·440행)은 Pages Function으로 R2의 `Range: 206`을 패스스루하며 `Cf-Cache-Status: HIT` 90%+를 기대했다. 공식 문서 재확인 결과 `caches.default.put()`은 **`206 Partial Content` 응답을 저장할 수 없고(에러)**(`https://developers.cloudflare.com/workers/runtime-apis/cache/`), 표준 CDN도 **512MB 초과 파일은 캐시하지 않는다**. 따라서 3단계(해외판)에서 R2 + PMTiles를 쓸 때는 클라이언트가 `.pmtiles`에 `Range`를 쏘는 대신, Protomaps 공식 Cloudflare 배포(`https://docs.protomaps.com/deploy/cloudflare`)처럼 **Worker가 R2에서 타일을 꺼내 `/{z}/{x}/{y}.mvt` (`200 OK`)로 응답하고 이를 캐시하는 구조**로 설계를 고친다(이 방식은 앱에서 PMTiles 리더 180줄도 덜어낸다).
4. **MVT 타일 경계선 패치의 버퍼(Buffer) 누락 및 다각형 구멍(섬) 버그 누락:**
   - 1차 답(324행)은 `0` 또는 `extent` 위의 선분만 건너뛰면 된다고 했으나, MVT 타일은 경계 바깥으로 버퍼(예: `-64~4160`)를 가지므로 **먼저 `[0, extent]`로 다각형을 자른 뒤 경계 변만 테두리에서 빼야** 인접 타일 중복 선이 사라진다.
   - 또한 [mapdraw.js](../app/run/lib/mapdraw.js#L262)가 모든 링의 감는 방향을 강제 통일하므로, MVT 내부 구멍(한강의 여의도·선유도 등)을 따로 처리하지 않으면 섬이 물로 채워지는 버그를 1차 답에서 놓쳤다.
5. **기타 세부 수치 정정:**
   - **Mapbox Vector Tiles API:** 1차 답(137행)에서 Mapbox SDK 밖 자체 그리기가 사실상 불가하다고 단정했으나, 공식 요금표(`https://www.mapbox.com/pricing`)상 직접 Vector Tiles API(월 20만 무료, 초과 1천당 $0.25)는 제3자/커스텀 클라이언트용으로 제공된다(다만 장기 캐시·영상 재배포 약관상 우리 앱에 부적합한 결론은 동일).
   - **Hetzner CX23 가격:** €5.49가 아니라 유럽 기준 약 €5.99/월(VAT 별도, 지역별 상이, `https://www.hetzner.com/cloud/`).
   - **GitHub Actions 러너 사양:** 비공개 저장소 표준 `ubuntu-latest`는 2코어 **8GB RAM · 14GB SSD**(공개 저장소는 4코어 16GB RAM · 14GB SSD, `https://docs.github.com/en/actions/reference/runners/github-hosted-runners`). 한국 빌드(PBF 280MB)는 여유롭지만, **3단계 전 세계 `planet.pmtiles`(120~140GB)는 14GB SSD 무료 러너에서 직접 빌드할 수 없다**(Protomaps 공식 추출본이나 별도 임시 머신 필요).
   - **CARTO Basemaps 유료 단가:** 1차 답에서 "확인 못 함"이었으나 공식 확인 결과 상업 월 100만 무료 초과 시 월 **$500(1천만 타일)**부터 시작해 소규모 앱에 부적합함이 확정되었다.

### 4-2. 바꾼 생각 (전략 수정 3가지)
1. **한국 주 창고 변경: `R2 + Pages Functions` → `새 Cloudflare Pages 무료 정적 창고(경량 OpenMapTiles z13 묶음)`**
   - Cloudflare Pages 무료 요금제는 **총 배포 용량 제한이 없고**, **파일 20,000개 · 파일당 25MiB · 정적 요청 무제한 · 신용카드 불필요 · 외부 Netlify DNS 하위 도메인 CNAME 무료 지원**이다(`https://developers.cloudflare.com/pages/platform/limits/`, `https://developers.cloudflare.com/pages/configuration/custom-domains/`).
   - 한국 육지 전체의 z13 묶음(약 7,500~9,000개) + 넓은 길용 z11(약 500개) + z9(약 50개)를 다 합쳐도 **1만 파일 미만**으로 20,000개 한도에 여유롭게 들어간다.
2. **OpenFreeMap 실측 대응: MVT 파서의 `poi`·`housenumber` 층 바이트 스킵 + 다중 줌(z14/z12/z10) 도입**
   - 해외 폴백(OpenFreeMap)에서 2.67MB를 내려받더라도, 순수 JS Protobuf 리더가 층 이름만 읽고 `poi`(67%)·`housenumber`(3%) 등은 Feature를 풀지 않고 길이만큼 건너뛰어(skip) 저가폰 CPU·메모리 부하를 1/3 이하로 줄인다.
   - 한국 자체 빌드(Planetiler)에서는 아예 `poi`·`housenumber`·불필요 언어·3D 속성을 빌드 단계에서 뺀다(서울 3×3 기준 0.92MB 이하, 속성 정리 시 약 0.55~0.75MB `[추정]`).
3. **12월 15일 안전 관문(체크포인트) 수용**
   - 신규 실측으로 OpenFreeMap이 말레이시아에서도 Cloudflare 캐시 덕분에 장당 0.45~0.73초로 빠르고 `name:ko`가 92% 들어 있음이 확인됐다. 만약 GitHub Actions 한국 Pages 창고 구축이 늦어지더라도, 1월 12명 시험은 같은 OpenMapTiles 해독기 위에서 **OpenFreeMap + 시험 생활권 견본**으로 일정 지연 없이 시작하고 2월 출시 전에 한국 Pages 창고를 켠다.

---

## 5. 최종 추천 한 가지와 단계 계획

### 5-1. 최종 추천 아키텍처 (5대 쟁점 최종 정리)

| 쟁점 | 최종 추천 (Gemini 2차 수정안) | 1차 3안 대비 위치·차이 |
| :--- | :--- | :--- |
| **한국 주 공급** | **GitHub Actions + Planetiler(경량 OpenMapTiles)** → z13/z11/z9 묶음(내부는 원본 MVT 4장, 단일 gzip) → **새 Cloudflare Pages 무료 정적 프로젝트(`maps.ronlee.kr`)** | **Claude(Pages 무카드·무제한 정적 z13) + Gemini(GitHub Actions 경량 OpenMapTiles)** 결합. 말레이시아 12KB/s 회선 차단·R2 카드·`206` 캐시·일 10만 한도 모두 제거. |
| **한국 밖(여행·해외)** | **OpenFreeMap 자동 예비**(같은 OpenMapTiles 스키마, `poi` 층 바이트 스킵, 4초/8초 상한 + `mapOpacity` 비차단). 해외판 규모 커지면 3단계에서 **R2 + Worker `/{z}/{x}/{y}.mvt`(`200 OK` 캐시)**로 전환. | **Gemini 1차 유지** (VersaTiles 이중 스키마 제거, Codex 수동 강제의 여행 UX 마찰 회피). |
| **요청 단위·위치 보호** | **한국(우리 창고):** 반칸 시프트 z13 2×2 묶음(4파일, 서울 모호성 **3.88km×3.88km**, 면적 현행의 12배!). 넓은 길은 z11 2×2 / z9 2×2.<br>**해외(OpenFreeMap):** 위도 적응형(`±50°`까지 z14 3×3, `±50°~72°`는 z13 기준 블록, `±72°` 초과 z12), 넓은 길은 z12/z10 3×3.<br>**공통:** 순서 무작위 섞기, **캐시 차집합 부분 요청 금지**(캐시 미적중 시 완전한 블록 재요청), 쿠키·기기ID 배제, 고정 `User-Agent`. | **Claude(z13 2×2 + 다중 줌) + Gemini(위도 적응 + 순서 섞기 + 차집합 금지)** 결합. Codex S2 9단계(25~50MB+)의 과도한 용량 회피. |
| **자료 꼴** | **OpenMapTiles MVT 하나로 완전 통일** → 앱 안 단일 순수 JS 해독기(`mvtcompact.js`) → 기존 `compact v1` 구조로 변환 (`mapdraw.js` 95% 유지). | **Gemini 1차 유지.** 한국 Pages 묶음도 내부를 경량 OpenMapTiles MVT 4장으로 담아 이중 스키마·이중 변환기를 없앰. |
| **법·허가·표기** | ① **개인정보 보호법 제28조의8:** 한국 창고(Cloudflare)는 제1항 제3호(처리위탁·보관) + 제2항 5대 고지 항목을 처리방침에 공개, 해외 예비(OpenFreeMap, 헝가리 Hyperknot Software Kft., 서버 위치 미기재·CDN 경유 명시)는 제1항 제1호 별도 동의 유지.<br>② **위치정보법 제9조:** 우리 도메인(`maps.ronlee.kr`)이 z13 칸 번호를 받으므로 **KISA `lbsc.kr`에 사전 질의**, 신고 대상 판정 시 정식 신고(또는 광역 시·도 수동 팩으로 전환).<br>③ **공간정보관리법:** 순수 OSM 원천·가공 이력 보존으로 출발.<br>④ **저작권:** [mapdraw.js](../app/run/lib/mapdraw.js#L879) 동적 표기(`© OpenMapTiles © OpenStreetMap contributors` / `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`) + 창고 안내 페이지에 ODbL 원천 날짜·빌드 스크립트 공개. | **Claude(제28조의8 제3호·ODbL) + Codex(5대 고지·공간정보 원칙) + Gemini(위치정보법 제9조 KISA 질의)** 전부 통합. |

**비용 요약 (1인 월 3회 새 동네, 2×2 z13 묶음 4파일 ≈ 1.0~1.5MB `[추정]`):**
- **한국 (출시 전 · 1천 · 1만 · 10만 명):** **전 구간 현금 0원** (Cloudflare Pages 정적 요청 무료·무제한, 신용카드 불필요, GitHub Actions 월 1회 한국 빌드 약 5분 `[추정]` / 무료 2,000분 이내).
- **해외 여행 예비 (출시 전 ~ 10만 명 초기 해외 비중 소수):** **0원** (OpenFreeMap 무료, 트래픽 늘면 후원 월 $10~20 권장 또는 3단계 R2 전환).
- **해외판 본격 확장 (3단계, 전 세계 `planet.pmtiles` 120~140GB on R2 + Workers Paid):** 저장 약 $1.7~$2.0 + Workers Paid $5 = **월 약 $7(약 1만 원)**(`[추정]`).

### 5-2. 핵심 코드 수정 범위 (최소 변경 원칙)
- **새 파일 `mvtcompact.js` (약 350~400줄 `[추정]`):** 순수 JS Protobuf/MVT 해독기(`poi`·`housenumber` 바이트 스킵 포함) + `DecompressionStream('gzip')` + OpenMapTiles → `compact v1` 매핑 + `[0, extent]` 클리핑 및 경계선 분리 + 위도 적응형 다중 줌(z14/z12/z10) 요청기 + 순서 섞기.
- **[mapdraw.js](../app/run/lib/mapdraw.js) (약 40~50줄):** ① `drawOsm`의 `area()`에서 클리핑된 타일 경계 선분 제외(이음매 제거), ② MVT 내부 구멍(한강 여의도·선유도 등)이 [262행](../app/run/lib/mapdraw.js#L262) 감는 방향 강제 통일에 덮이지 않도록 구멍 링 지원(`evenodd` 또는 별도 링 그룹), ③ [10·879행](../app/run/lib/mapdraw.js#L879) `ATTRIBUTION`을 `map.attribution` 동적 표기로 변경, ④ [60행](../app/run/lib/mapdraw.js#L60) `fitView`의 `bboxForRoute(points)` 기반 `gridOnly` 조건 완화(넓은 길·날짜변경선 지도 숨김 버그 수정).
- **[mapstore.js](../app/run/lib/mapstore.js) (약 50~70줄):** ① 캐시 적중 판정을 경로 `bounds`가 아니라 **카드 여백 포함 범위**로 수정, ② `CACHE_LIMIT`을 8개 → 24개(용량 상한 약 30MB)로 확대하되 **완전 블록 단위 저장·재요청(차집합 요청 금지)**, ③ `bundled` 상세도 우선순위 처리, ④ 한국 Pages 창고(4초) → OpenFreeMap(4초) 비차단 폴백(최대 8초).
- **[osmcompact.js](../app/run/lib/osmcompact.js) / [map-consent.js](../app/run/lib/map-consent.js) / Capacitor:** 공개 Overpass 호출(`fetchOsm`, `ENDPOINTS`)은 출시판에서 제거하고 단순화·건물 상한 로직만 재사용. `map-consent.js` 로직은 그대로 두고 안내 문구만 갱신. Capacitor 설정에 `appendUserAgent: 'Runee/1.0 (+https://ronlee.kr)'` 추가.

### 5-3. 단계별 실행 계획 (누가 · 며칠)

| 단계 | 할 일 | 담당 | 소요 `[추정]` | 완료·통과 기준 |
| :--- | :--- | :---: | :---: | :--- |
| **1단계: 1월 비공개 시험 전**<br>*(2026-12-01 ~ 12-22)* | **1-1.** 새 Cloudflare Pages 프로젝트 생성 + Netlify DNS `maps.ronlee.kr` CNAME 1줄 추가 + GitHub 저장소 Actions 권한 확인 | 사람(사용자) | 0.5일 | `maps.ronlee.kr` HTTPS 응답 확인 (카드 등록 0) |
| | **1-2.** GitHub Actions 워크플로 작성: Geofabrik `south-korea-latest.osm.pbf` → Planetiler 경량 OpenMapTiles(`poi`·`housenumber`·불필요 언어 제거) → z13/z11/z9 묶음 생성 → Pages 배포 | 개발 방(AI) | 2일 | 한국 총 파일 < 15,000개, 종로 z13 2×2(4파일) 합계 < 1.5MB, 실행 < 15분 |
| | **1-3.** `mvtcompact.js` 구현 + [mapdraw.js](../app/run/lib/mapdraw.js)(이음매·한강 섬 구멍·동적 출처·`gridOnly`) + [mapstore.js](../app/run/lib/mapstore.js)(카드 여백 적중·비차단 `mapOpacity`·폴백) + Capacitor `appendUserAgent` | 개발 방(AI) | 3.5일 | 여의도(섬)·올림픽공원(호수)·종로(고밀도 건물 25,306개 상한·도로명) 기존 견본 대비 육안 합격 |
| | **1-4.** 로컬 가짜 공급자 자동 검증(위도 0·37.5·60·80도, 날짜변경선, 세로 카드 비율, 캐시 차집합 0건, 끄기/만 14세 미만 요청 0건) | 개발 방(AI) | 1일 | 모든 프라이버시·경계 테스트 100% 통과 |
| | **1-5.** 처리방침 제28조의8 5대 고지 초안 작성 + 실기기 시험(한국 좌표 모의 + 말레이시아 KL 실측, PNG·GIF·영상 출처 표기 확인) | 사람 0.5일 + AI 1일 | 1.5일 | 한국 창고 < 1초, KL OpenFreeMap < 3초, 실패율 0% |
| | **※ 12월 15일 관문:** `1-2` 한국 Pages 빌드가 지연되면, 1월 12명 시험은 같은 해독기로 **OpenFreeMap + 시험 생활권 견본**으로 먼저 착수 | 본기지 판단 | — | 1월 첫 주 시험 일정 절대 미루지 않음 |
| **2단계: 2월 한국 정식 출시 전**<br>*(2027-01-04 ~ 01-29)* | **2-1.** **KISA 위치정보지원센터(`lbsc.kr`)**에 데이터 흐름도 1쪽 제출해 위치정보법 제9조 신고 대상 여부 공식 회신 확보(해당 시 무료 신고 진행) | 사람(사용자) | 0.5일 (회신 3~7영업일) | 서면 회신 보관 또는 신고 필증 확보 |
| | **2-2.** 12명 14일 연속 비공개 시험 결과 반영: 신도시·지방 공원·제주·도서 품질 점검, 중저가 폰 해독 시간(목표 300ms 이하)·메모리 튜닝 | 개발 방(AI) 2일 + 사람 1일 | 3일 | 상세·기본·격자 비율 분리 집계, 크래시 0건 |
| | **2-3.** 지도 없는 인증 다듬기(+ 선택: Natural Earth 초경량 개요도 1~2MB 보험), `maps.ronlee.kr`에 ODbL 원천 날짜·빌드 안내 페이지 게시, 분기/월 1회 GitHub Actions 자동 갱신 | 개발 방(AI) | 2일 | 비행기 모드·동의 거부에서도 완성된 인증 카드 생성 |
| | **2-4.** 개인정보 처리방침 최종 문구(Cloudflare 수탁 + OpenFreeMap 제3자 5대 고지) 확정 및 스토어 배포 | 사람(사용자) | 1일 | Play 14일 시험 요건 충족 후 정식 심사 제출 |
| **3단계: 해외판 출시 전**<br>*(반응 확인 후)* | **3-1.** 해외 트래픽 증가 시 R2 활성화(카드 등록) + Protomaps 공식 방식의 **Cloudflare Worker(`/{z}/{x}/{y}.mvt` `200 OK` 엣지 캐시)** 배포(주요 권역 또는 전 세계 `planet.pmtiles`, 월 ~$7 `[추정]`). 앱은 URL만 교체. | 개발 방(AI) 3일 + 사람(월 $7 승인) | 3~4일 | 한국·해외 모두 우리 CDN 1차 응답, MVT 해독기 변경 0줄 |
| | **3-2.** 다국어 지명 우선순위(`name:ko` → `name:en` → 현지 `name`, 앱 언어 연동) + 선택형 "시·도/도시 Wi-Fi 미리 받기" 팩 추가 | 개발 방(AI) | 3일 | 도쿄·파리·KL·북유럽 현지/한국어 지명 자연 표시 + 완전 오프라인 여행 모드 |

---

## 6. 남은 갈림길을 가를 가장 싼 확인 방법

세 모델의 의견이 끝까지 갈릴 수 있는 지점은 딱 **4가지**다. 모두 반나절~메일 한 통으로 결론을 낼 수 있다.

| 남은 갈림길 | 가장 싼 확인 방법 | 비용·시간 | 이 결과에 따른 분기 |
| :--- | :--- | :---: | :--- |
| **1. 한국 경량 OpenMapTiles Pages 묶음이 실제로 20,000파일·용량 목표 안에 드는가?**<br>*(Claude JSON vs Gemini MVT 묶음 vs Codex 30MB 동봉)* | GitHub Actions에서 `south-korea-latest.osm.pbf`로 Planetiler 경량 프로파일(`poi`·`housenumber`·외국어 제거) **시험 빌드 1회** 실행 후, 총 z13 파일 수·종로 z13 2×2 크기·실제 폰 해독 시간(ms)을 측정. | **0원 · 반나절** (Actions 약 5~10분) | ① 파일 < 15,000개 & 종로 2×2 < 1.5MB & 해독 < 300ms → **최종 추천 확정**. ② 저가폰 MVT 해독이 1초를 넘으면 → 한국 창고 묶음만 빌드 단계에서 `compact v1` JSON으로 내려 둠(Claude 쪽으로 선회). |
| **2. 우리 도메인(`maps.ronlee.kr`)이 z13 칸 번호(3.88km)를 받는 것이 위치정보법 제9조 신고 대상인가?**<br>*(Gemini·Codex 경계 vs 단순 정적 자산 해석)* | **KISA 위치정보지원센터(`https://www.lbsc.kr/`)** 온라인 상담에 "계정·DB 저장 없이 폰에서 3.88km 격자 정적 지도 파일 URL만 Cloudflare Pages에서 GET하는 구조"를 **A4 1쪽 흐름도**로 질의. | **0원 · 작성 15분** (회신 3~7영업일) | ① 비대상 회신 → 그대로 출시. ② 대상 회신 → 1인/소상공인 무료 신고 진행(신고 부담을 원치 않으면 한국 1차를 이용자 수동 선택 시·도 팩으로 전환). |
| **3. OpenFreeMap 1회 자동 호출(3×3 = 9장)이 OpenFreeMap 약관과 한국·해외 속도에 완전히 부합하는가?**<br>*(Gemini·Claude 자동 예비 vs Codex 수동 한정)* | OpenFreeMap 운영사(`info@openfreemap.org`)에 **메일 1통** 발송: "한국 주 창고 외 해외 여행지 예비로 러닝 앱이 1회 9타일(고유 User-Agent, IndexedDB 캐시) 자동 조회 + 인증 영상에 `OpenFreeMap © OpenMapTiles Data from OpenStreetMap` 표기 시 약관 적합 여부" 확인. *(속도는 이미 본기지 실측으로 장당 0.45~0.73초 확인됨.)* | **0원 · 10분** | ① 적합 회신 → 자동 예비 확정. ② 오프라인 저장은 반드시 버튼 클릭이어야 한다는 회신 → 해외 여행지만 "지도 받기" 버튼 1탭(수동)으로 조정(Codex 쪽 일부 수용). |
| **4. 개인정보 처리방침에 Cloudflare 무료 Pages의 처리 국가·보존기간을 어떻게 적어야 하는가?**<br>*(Codex 경고 vs 제28조의8 제1항 제3호)* | Cloudflare 고객 DPA(`https://www.cloudflare.com/cloudflare-customer-dpa/`) 및 하위처리자 목록(`https://www.cloudflare.com/gdpr/subprocessors/`) **문서 2쪽**에서 법인명(Cloudflare, Inc., 미국)·연락처·로그 보존 원칙을 발췌해 제28조의8 제2항 5대 항목 표로 작성, 예정된 법무 확인에 1항목으로 묶어 검토. | **0원 · 1시간** | 5대 항목 빈칸 해소 후 2월 출시 처리방침에 반영. 1월 비공개 시험 중 미확정이면 시험자 고지 안내문으로 선대응. |

---

## 참고 공식 출처 (모두 2026-11-29 재확인)

- **OpenFreeMap (공식·약관·개인정보):** https://openfreemap.org/ · https://openfreemap.org/tos/ · https://openfreemap.org/privacy/
- **OpenMapTiles 스키마 (CC-BY 4.0 출처 의무):** https://openmaptiles.org/
- **VersaTiles (상업 20% 기부 기대치·데모 서버 안내):** https://versatiles.org/ · https://docs.versatiles.org/guides/use_tiles_versatiles_org.html
- **Shortbread 스키마 1.0 · 1.1 (건물 z14, 다국어 `name_ko` 1.1 도입):** https://shortbread-tiles.org/schema/1.0/ · https://shortbread-tiles.org/schema/1.1/
- **Geofabrik 한국 (원본 PBF · 실험적 Shortbread MBTiles):** https://download.geofabrik.de/asia/south-korea.html
- **Cloudflare Pages 한도·요금·맞춤 도메인:** https://developers.cloudflare.com/pages/platform/limits/ · https://developers.cloudflare.com/pages/functions/pricing/ · https://developers.cloudflare.com/pages/configuration/custom-domains/
- **Cloudflare R2 요금·공개 버킷·부분 CNAME 설정:** https://developers.cloudflare.com/r2/pricing/ · https://developers.cloudflare.com/r2/buckets/public-buckets/ · https://developers.cloudflare.com/dns/zone-setups/partial-setup/
- **Cloudflare Workers Cache API (`206` 저장 불가):** https://developers.cloudflare.com/workers/runtime-apis/cache/
- **Protomaps (v4 건물 z14 병합/z15 개별 · 전 세계 크기 · Cloudflare Worker 배포):** https://docs.protomaps.com/basemaps/layers · https://docs.protomaps.com/basemaps/downloads · https://docs.protomaps.com/deploy/cloudflare
- **GitHub Actions 러너 사양(비공개 8GB / 공개 16GB RAM, 14GB SSD)·과금:** https://docs.github.com/en/actions/reference/runners/github-hosted-runners · https://docs.github.com/en/actions/concepts/billing-and-usage
- **Overpass.ch 요금·상업 이용 약관:** https://overpass.ch/pricing · https://overpass.ch/legal/terms
- **Stadia Maps · MapTiler · Mapbox · Google Maps · 네이버 클라우드 · 카카오맵 · Hetzner:** https://stadiamaps.com/pricing/ · https://www.maptiler.com/cloud/pricing/ · https://www.maptiler.com/terms/cloud/ · https://www.mapbox.com/pricing · https://developers.google.com/maps/billing-and-pricing/pricing · https://www.ncloud.com/product/applicationService/maps · https://devtalk.kakao.com/t/android-sdk-v2/152340 · https://devtalk.kakao.com/t/topic/152815 · https://www.hetzner.com/cloud/
- **Google Play 크기 한도 · 12명 14일 비공개 시험 요건:** https://support.google.com/googleplay/android-developer/answer/9859372 · https://support.google.com/googleplay/android-developer/answer/14151465
- **S2 셀 공식 크기표 · 행정안전부 도로명주소 전자지도:** https://s2geometry.io/resources/s2cell_statistics.html · https://www.data.go.kr/data/15050413/fileData.do
- **한국 법령·공공 안내 (개인정보 보호법 제28조의8, 위치정보법 제9조·제40조, KISA 위치정보지원센터, 공간정보관리법 제16조·제21조):** https://www.law.go.kr/법령/개인정보보호법 · https://www.law.go.kr/법령/위치정보의보호및이용등에관한법률 · https://www.lbsc.kr/ · https://www.law.go.kr/법령/공간정보의구축및관리등에관한법률
- **OSM ODbL · 출처 표기 지침:** https://opendatacommons.org/licenses/odbl/1-0/ · https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
- **Cloudflare 법무·하위처리자:** https://www.cloudflare.com/cloudflare-customer-dpa/ · https://www.cloudflare.com/gdpr/subprocessors/
