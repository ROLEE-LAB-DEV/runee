# 61 지도 공급 — Gemini 1차 답

> **작성 기준일:** 2026-11-29  
> **근거 코드:** [osmcompact.js](../app/run/lib/osmcompact.js), [mapstore.js](../app/run/lib/mapstore.js), [mapdraw.js](../app/run/lib/mapdraw.js), [map-consent.js](../app/run/lib/map-consent.js), [mapdata-index.json](../app/run/mapdata/index.json)

---

## 핵심 결론부터

**지금 터진 Overpass 장애는 앱 이름표(User-Agent)만 고쳐서 풀 수 있는 문제가 아닙니다.** 공개 Overpass 서버는 앱의 상업·정기 이용을 막고 있으며, 매 요청마다 원격 데이터베이스를 실시간으로 뒤지기 때문에 도심 건물 질의(`wr["building"]`)가 걸리면 한국이든 해외든 20~70초 무응답이 되풀이됩니다. 더구나 [osmcompact.js](../app/run/lib/osmcompact.js#L11-L15)의 세 서버 중 `overpass.kumi.systems`는 이미 `overpass.private.coffee`로 통합된 동일 계열이라 사실상 백업도 2곳뿐입니다.

**최선의 해법은 “표준 벡터 타일(MVT) 순수 JS 해독기 + 자체 정적 창고(Cloudflare R2의 PMTiles) 주 공급 + 해외·여행지 OpenFreeMap 자동 보완” 조합입니다.**

- **왜 이것이 최선인가:**
  1. **지금 그린 게임풍 지도 95% 보존:** [mapdraw.js](../app/run/lib/mapdraw.js#L274-L438)가 요구하는 자료는 딱 7개 도형 층(`water`, `waterway`, `park`, `building`, `road_major`, `road_minor`, `path`)과 2개 이름 목록(`roads`, `places`)뿐입니다. 표준 **벡터 타일(MVT, 지도를 그림이 아니라 선·면 좌표 덩어리로 미리 쪼개 둔 압축 파일)**의 대표 규격인 **OpenMapTiles 스키마(지도 층과 속성 이름 약속)**에 이 7개 층과 한국어 이름(`name:ko`)이 모두 들어 있습니다. 외부 라이브러리나 빌드 도구 없이 순수 JS 약 350줄로 벡터 타일을 지금의 `compact v1` 구조로 바꾸면, [mapdraw.js](../app/run/lib/mapdraw.js)와 [map-consent.js](../app/run/lib/map-consent.js)를 거의 그대로 살립니다.
  2. **1월 비공개 시험 전 완성 가능(약 5~7일):** 기존 Overpass 호출부([osmcompact.js](../app/run/lib/osmcompact.js#L234-L283))만 갈아끼우는 구조라 일정 리스크가 매우 낮습니다.
  3. **출시 전 현금 0원, 10만 명 글로벌 확장 시에도 월 1만 원 안팎:** 한국 전체를 담은 **PMTiles(수십만 개 타일을 파일 하나로 묶어 필요한 바이트 구간만 잘라 받는 형식)**는 확대 단계 z0~z14 기준 약 150~400MB(`[추정]`)로, **Cloudflare R2 무료 한도(10GB 저장, 월 1,000만 회 읽기, 전송료 0원)**에 여유롭게 들어갑니다. 나중에 해외판을 열어도 전 세계 `planet.pmtiles`(z0~z14 약 70~90GB `[추정]` / z0~z15 약 120GB)를 R2에 올리는 비용이 **월 $1.2~$1.7(약 1,700~2,400원)**에 불과하며, 10만 명 규모에서도 총 월 **$6~$8(약 9,000~11,000원)** 선에서 끝납니다.
  4. **한국은 제3자 미경유, 여행지도 100% 작동:** 한국 요청의 대부분은 제3자 지도 회사가 아닌 우리 Cloudflare 창고에서 0.1~0.3초 안에 끝납니다. 쿠알라룸푸르·도쿄·파리 같은 해외 여행지에서는 **OpenFreeMap**(무료·상업 이용 허용·전 세계 지원·OpenMapTiles 스키마 동일)으로 자동 연결되어 빈 지도가 뜨지 않습니다.
  5. **카드 등록 미루기 경로도 존재:** 사용자가 1월 시험 전까지 R2 카드 등록을 보류하고 싶다면, 1월 12명 시험 기간만 **OpenFreeMap 1차 + 한국 핵심 권역 Cloudflare Pages 정적 파일**로 완전 무카드·0원 운영 후, 2월 출시 전 R2 주소만 한 줄 켜면 됩니다.
  6. **숨겨진 개인정보·법적 쟁점 선제 발견:** 현재 [osmcompact.js](../app/run/lib/osmcompact.js#L203-L204)의 `coarseBboxForRoute`는 경도 폭을 한국 위도(37.5°)에 고정해 두어, 북유럽 같은 고위도에서는 격자 가로폭이 1km 아래로 줄어드는 허점이 있습니다. 이를 위도 적응형 고정 타일 블록(지구 어디서나 가로·세로 1.5km 이상)으로 고쳐야 합니다. 또한 **우리 서버(Cloudflare Functions/R2)로 위치 기반 타일 번호를 받는 구조가 한국 위치정보법 제9조 ‘위치기반서비스사업 신고’ 대상인지**는 반드시 사전 확인이 필요합니다.

> **전문 용어 풀이(이 글에서 처음 나오는 말)**  
> - **벡터 타일(MVT, Mapbox Vector Tile):** 지도를 바둑판처럼 네모 칸으로 나눈 뒤, 완성된 그림(PNG)이 아니라 도로·강·건물의 좌표와 이름을 작은 이진 파일(`.pbf`)에 담아 두는 방식. 폰에서 원하는 게임풍 색깔로 직접 그릴 수 있습니다.  
> - **래스터 타일(Raster Tile):** 서버가 미리 그림(PNG·WebP)으로 그려 둔 바둑판 조각. 그대로 화면에 붙이기만 하므로 우리만의 게임풍으로 다시 그리기 어렵습니다.  
> - **PMTiles:** 수많은 타일 파일을 하나의 큰 파일(`.pmtiles`)로 묶어 두고, 앱이 **HTTP Range 요청(파일 전체가 아니라 필요한 바이트 구간만 골라 받는 표준 웹 기능)**으로 필요한 타일만 쏙 뽑아 쓰는 형식입니다. 전용 지도 서버가 필요 없습니다.  
> - **CDN(콘텐츠 전송망) / 이그레스(Egress):** 전 세계 가까운 거점에 파일을 복사해 빨리 보내 주는 망이 CDN, 창고에서 이용자 폰으로 빠져나가는 데이터 전송에 붙는 요금이 이그레스입니다.  
> - **ODbL(Open Database License):** 오픈스트리트맵(OSM)의 공개 허가 규칙. 출처를 밝히면 상업 앱·영상·그림에 무료로 쓸 수 있습니다.  
> - **CORS:** 웹뷰·브라우저에서 다른 도메인 서버의 자료를 자바스크립트로 읽어 캔버스에 그릴 때 서버가 허용해 주는 보안 머리말.

---

## 1. 가능한 길 14가지 (축 조합 전체 지도)

자료 원천 × 자료 꼴 × 받는 곳 × 받는 때 × 그리기 5개 축을 섞어 **14가지 후보**를 정리했습니다.

| 번호 | 길 이름 | 자료 원천 | 자료 꼴 | 받는 곳 | 받는 때 | 그리기 방식 |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **공개 Overpass 보수** (현행 + UA 수정) | OSM | 실시간 질의 JSON | 공개 무료 서버 | 달린 뒤 실시간 | `mapdraw.js` 유지 |
| **2** | **공개 무료 벡터 타일** (OpenFreeMap·VersaTiles) | OSM | 표준 벡터 타일(MVT) | 공개 무료 CDN | 달린 뒤 실시간 | `mapdraw.js` 유지(디코더 추가) |
| **3** | **자체 창고 PMTiles** (R2 + Pages Functions) | OSM(Protomaps·Planetiler) | 단일 `.pmtiles`(Range) | 우리 R2 창고 | 달린 뒤 실시간 | `mapdraw.js` 유지(디코더 추가) |
| **4** | **자체 창고 미리 자른 칸** (한국 Z13 `compact.json.gz` on Pages) | OSM(Geofabrik 사전가공) | 기존 `compact v1` gzip | 우리 Pages 창고 | 달린 뒤 실시간 | `mapdraw.js` **100% 유지** |
| **5** | **상용 OSM 벡터 타일 API** (MapTiler·Stadia·Mapbox) | OSM(+보강) | 표준 벡터 타일(MVT) | 유료 상용 서버 | 달린 뒤 실시간 | MapTiler/Stadia 유지, Mapbox SDK 강제 |
| **6** | **공개·상용 그림 타일** (OSM 표준·CARTO) | OSM | 래스터 그림(PNG) | 공개/상용 타일 서버 | 달린 뒤 실시간 | 캔버스 배경 합성(게임풍 포기) |
| **7** | **Overture Maps 자체 가공** (GeoParquet→PMTiles) | Overture(OSM+MS+Google+TomTom) | PMTiles/MVT 변환본 | 우리 R2 창고 | 달린 뒤 실시간 | `mapdraw.js` 유지(디코더 추가) |
| **8** | **한국 정부 공간정보** (브이월드 WMTS/WFS) | 국토지리정보원·국토부 | 그림 타일 / 벡터 WFS | 정부 무료 서버(국내) | 달린 뒤 실시간 | 배경 합성 또는 변환 |
| **9** | **국내 상용 지도** (네이버 클라우드 Maps·카카오맵) | 네이버·카카오 독자 DB | 동적 지도 SDK / 정적 이미지 | 국내 상용 서버 | 달린 뒤 실시간 | 제공자 지도 도구(자체 그리기 포기) |
| **10** | **글로벌 상용 지도** (Google Maps Platform) | 구글 독자 DB | 동적 SDK / Static / Tiles | 글로벌 상용 서버 | 달린 뒤 실시간 | 제공자 지도 도구(자체 그리기 포기) |
| **11** | **앱 내장·스토어 자산 팩** (Play Asset Delivery·iOS ODR) | OSM 사전가공 | 한국 전체 통째 파일 | 이용자 폰(스토어 배포) | 앱 설치 시/자동 후속 | `mapdraw.js` 유지 |
| **12** | **이용자 선택형 동네·도시 팩 미리 받기** | OSM 사전가공 | 시·도/도시별 PMTiles·압축팩 | 우리 R2/Pages 창고 | 달리기 전(Wi-Fi 선택) | `mapdraw.js` 유지 |
| **13** | **자체 상시 VPS 타일/Overpass 서버** (Hetzner 등) | OSM | MVT 또는 자체 Overpass | 우리 상시 서버(VPS) | 달린 뒤 실시간 | `mapdraw.js` 유지 |
| **14** | **지도 없는 절차적 게임 지형·등고선 카드** | 지도 없음(또는 고도 DEM) | 폰 내 생성 | 외부 서버 없음 | 오프라인 즉시 | `mapdraw.js` 확장(격자 고도화) |

---

## 2. 길별 상세 비교 (요금·약관·위치 노출·비용·위험)

### 비용 추산 공통 가정
- 타겟: 주 3회(월 12회) 러닝. 그중 **약 75~80%는 집·회사 근처 단골 코스**라 폰의 IndexedDB(웹 앱 내부 저장소) 캐시에 적중해 네트워크 요청 **0회**.
- **신규 지도 요청(캐시 미적중): 이용자 1인당 월 평균 3회**로 가정(`[추정]`, 주말 원정·여행 포함).
- 벡터 타일 1회 요청 = 고정 3×3 블록(**Z14 타일 9개**, 약 300~600KB) 또는 PMTiles Range 요청 약 **12회**(헤더·디렉터리 포함).
- 환율 계산 참고: $1 ≈ 1,400원 기준.

---

### 길 1. 공개 Overpass 보수 (현행 유지 + Capacitor `User-Agent` 수정)
- **제공자:** `overpass-api.de`(독일), `overpass.private.coffee`(오스트리아 비영리; 구 `overpass.kumi.systems` 승계).
- **요금·한도·약관:** 무료. 단 `overpass-api.de`는 **정기·앱 이용 시 모든 이용자 합산 하루 100회·10MB 미만** 수준을 권고하고, **상업 이용은 자체·유료 서버로 가라**고 명시하며 429/406 시 30초 이상 대기를 요구합니다. `overpass.private.coffee`는 상업 이용 허용·엄격한 제한 없음이나 대규모 시 사전 연락(`support@private.coffee`) 요구, 보장(SLA) 없음.
  - 자체 그리기 ✅ / 폰 캐시 ✅(권장) / 영상·SNS 공유 ✅(ODbL) / 상업 이용 ❌(`overpass-api.de`)·△(`private.coffee`).
- **필요 표기:** `© OpenStreetMap contributors` (ODbL 및 `openstreetmap.org/copyright` 안내).
- **코드 변경량:** 아주 작음(`capacitor.config`에 `appendUserAgent`/`overrideUserAgent` 추가, `kumi.systems` 중복 제거).
- **위치 노출:** 독일·오스트리아 공개 서버에 `IP + 약 1.1km 격자 중심 사각형` 전송.
- **비용:** 출시 전 0원 / 1천 명 0원(단 약관 위반) / 1만~10만 명 차단·불가.
- **만드는 기간:** 0.5~1일.
- **큰 위험:** **구조적 탈락.** 도심 건물 질의 자체의 느림(20~70초 타임아웃)과 `overpass-api.de` 상업·합산 한도 때문에 출시 직후 바로 막힙니다.
- **출처(2026-11-29 확인):**
  - OSM 위키 Overpass API 정책: https://wiki.openstreetmap.org/wiki/Overpass_API
  - OSMF ODbL 출처 가이드라인: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
  - Capacitor 설정 문서: https://capacitorjs.com/docs/config

### 길 2. 공개 무료 벡터 타일 CDN (OpenFreeMap / VersaTiles)
- **제공자:** **OpenFreeMap**(헝가리 Hyperknot Software Kft., Hetzner EU 서버 + 선택적 Cloudflare CDN), **VersaTiles**(독일 중심 오픈소스 커뮤니티, `tiles.versatiles.org`).
- **요금·한도·약관:**
  - **OpenFreeMap:** **완전 무료, API 키 없음, 요청·조회 수 제한 없음, 상업 이용 명시적 허용.** 단 **무보증(No SLA)**, 대량 스크래핑 금지. 오프라인 저장 기능을 넣을 때는 **1회 다운로드당 3,000타일·50MB 이하, 동시 요청 최대 4개, 앱 식별 User-Agent 필수** 조건 준수 시 허용.
  - **VersaTiles:** 공개 데모 서버(`tiles.versatiles.org`)는 무보증·변경 가능. 상업 이용 시 절감액의 20% 기부를 커뮤니티 원칙으로 권장.
  - 자체 그리기 ✅(MVT 원시 벡터 + CORS 허용) / 폰 캐시 ✅(오프라인 한도 내) / 영상·SNS 공유 ✅(ODbL Produced Work) / 상업 이용 ✅.
- **필요 표기:** `© OpenStreetMap contributors` (+ OpenMapTiles / VersaTiles 데이터 출처 안내 권장).
- **코드 변경량:** 중간(순수 JS MVT 해독기 + OpenMapTiles→`compact` 변환기 ~350줄 + `mapdraw.js` 타일 경계 테두리 처리 ~25줄).
- **위치 노출:** OpenFreeMap(헝가리 법인·EU 서버)에 `IP + Z14 타일 좌표`. 공식 개인정보처리방침상 **기본 접근 로그에 IP 미저장**, 오류 로그만 7일 후 삭제(보안 사고 시 최대 30일). 단 한국 법상 국외 이전 고지는 필요.
- **비용:** 출시 전 0원 / 1천·1만·10만 명 모두 0원(기부 권장).
- **만드는 기간:** 4~6일.
- **큰 위험:** **단일 외부 무료 인프라 의존성.** 후원 기반 1인·소규모 운영이라 갑자기 장애가 나거나 정책이 바뀌어도 항의할 SLA가 없고, 아시아·한국에서의 응답 속도가 유럽보다 느릴 수 있음(실측 필요).
- **출처(2026-11-29 확인):**
  - OpenFreeMap 공식·약관·개인정보: https://openfreemap.org/ , https://openfreemap.org/terms/ , https://openfreemap.org/privacy/
  - OpenFreeMap GitHub: https://github.com/hyperknot/openfreemap
  - VersaTiles 공식 문서: https://versatiles.org/

### 길 3. 자체 정적 창고 PMTiles (Protomaps / 자체 Planetiler 빌드 + Cloudflare R2 + Pages Functions)
- **제공자:** 데이터 원천 **OSM** (빌드 도구: **Protomaps** 일일 빌드 `build.protomaps.com` 또는 **Planetiler** OpenMapTiles 스키마), 저장·전송 **Cloudflare R2 + Pages Functions**(`ronlee.kr` 하위 CNAME).
- **요금·한도·약관:**
  - **Protomaps/PMTiles:** PMTiles 규격 CC0, 코드 BSD-3, 지도 데이터 ODbL. 자체 창고에 올려 쓰는 데 **상업·캐시·자체 그리기·영상 공유 제한 전혀 없음**(단 `build.protomaps.com`을 앱에서 직접 호출하지 말고 추출해 자사 창고에 올려야 함).
  - **Cloudflare R2:** 영구 무료 **저장 10GB/월, 쓰기(Class A) 100만 회/월, 읽기(Class B) 1,000만 회/월, 전송료(이그레스) $0**. 초과 시 저장 **$0.015/GB·월**, 읽기 **$0.36/100만 회**. **단 무료라도 R2 활성화 시 신용카드 등록 필수.**
  - **Cloudflare Pages Functions(Workers 공유):** 무료 **일 10만 요청**(월 약 300만), 유료 Workers Paid **$5/월(월 1,000만 요청)**. 2023년 Cloudflare 약관 개편으로 R2·Pages에 직접 올린 비HTML 정적 파일 전송은 구 2.8조 위반 아님.
  - 자체 그리기 ✅ / 폰 캐시 ✅ / 영상·SNS 공유 ✅ / 상업 이용 ✅.
- **필요 표기:** `© OpenStreetMap contributors` (Protomaps 빌드 사용 시 `© Protomaps` 병기 권장).
- **코드 변경량:** 중간(길 2의 순수 JS MVT 해독기 + 경량 PMTiles v3 리더 ~180줄 + Pages Function Range 핸들러 ~40줄).
- **위치 노출:** **제3자 지도사 노출 0.** 오직 이미 사용 중인 인프라 수탁자 Cloudflare로 `IP + .pmtiles 바이트 범위(Range)`만 전송. 단 **우리 도메인(`ronlee.kr`)이 받는 요청이므로 위치정보법 제9조 신고 대상 여부 확인 필요.**
- **비용:**
  - 출시 전(한국 추출본 0.2~0.4GB `[추정]`): **$0/월**.
  - 1천 명(한국, 월 3.6만 읽기): **$0/월**.
  - 1만 명(한국, 월 36만 읽기): **$0/월** (전 세계 `planet.pmtiles` 80~120GB로 확장 시 저장비만 **월 $1.05~$1.65**).
  - 10만 명(글로벌 `planet.pmtiles` 120GB, 월 360만 읽기·일 12만 요청): 저장 $1.65 + Workers Paid $5.00 + 읽기 $0(1,000만 무료 내) = **약 $6.65/월(약 9,300원/월)**.
- **만드는 기간:** 5~8일(GitHub Actions 빌드 스크립트 포함).
- **큰 위험:** ① R2 카드 등록 필요, ② `ronlee.kr` DNS가 Netlify에 있어 R2 직접 커스텀 도메인 대신 Pages Functions 경유 필요(무료 일 10만 요청 상한 주의), ③ Protomaps 기본 v4 빌드는 **z14에서 건물이 합쳐져 있고 개별 건물은 z15부터** 나옴 → Planetiler로 OpenMapTiles z14 빌드를 뽑아 해결.
- **출처(2026-11-29 확인):**
  - Protomaps 다운로드·레이어·Cloudflare 배포: https://docs.protomaps.com/basemaps/downloads , https://docs.protomaps.com/basemaps/layers , https://docs.protomaps.com/deploy/cloudflare
  - Cloudflare R2·Workers 요금 & 약관 개편: https://developers.cloudflare.com/r2/pricing/ , https://developers.cloudflare.com/workers/platform/pricing/ , https://blog.cloudflare.com/updated-tos/

### 길 4. 자체 정적 창고 미리 자른 칸 파일 (한국 Z13 고정 격자 `compact.json.gz` on Cloudflare Pages)
- **제공자:** OSM(Geofabrik `south-korea-latest.osm.pbf`, 약 279MB) → GitHub Actions에서 우리 `compact v1` JSON으로 사전 변환 → **새 Cloudflare Pages 프로젝트**(계정당 100개까지 무료).
- **요금·한도·약관:** Cloudflare Pages 무료 한도 **프로젝트당 파일 20,000개, 파일당 25 MiB, 대역폭·요청 무제한, 신용카드 불필요.** 한국 육지 면적(~10만 km²)을 **Z13 칸(서울 기준 약 3.88km×3.88km ≈ 15km²)**으로 자르면 약 **7,500~9,000개 파일**(`[추정]`)로 20,000개 한도 안에 들어감! 파일당 크기 10~350KB(종로 실측 16.9km² gzip 333KB 기준).
  - 자체 그리기 ✅ / 폰 캐시 ✅ / 영상·SNS 공유 ✅ / 상업 이용 ✅.
- **필요 표기:** `© OpenStreetMap contributors`.
- **코드 변경량:** 아주 작음([osmcompact.js](../app/run/lib/osmcompact.js)의 `fetchOsm`을 정적 JSON URL 1~4개 GET + 병합으로만 교체, **`mapdraw.js` 0줄 수정**).
- **위치 노출:** 제3자 지도사 없음. Cloudflare Pages에 `IP + Z13 칸 번호(약 3.9km 격자)`. 기존 1.1km보다 훨씬 덜 드러남.
- **비용:** 출시 전·1천·1만·10만 명 모두 **$0/월**(한국 한정, Pages 무제한 트래픽).
- **만드는 기간:** 4~6일(Python/Node로 PBF→Z13 `compact` 일괄 변환 스크립트 작성 포함).
- **큰 위험:** **해외판·해외 여행지 확장 불가!** 전 세계 육지는 Z13 칸이 수천만 개라 Pages 20,000개 한도를 완전히 넘깁니다. 한국 전용 임시 방편으로는 훌륭하지만, 해외판을 열 때 결국 벡터 타일/PMTiles로 다시 만들어야 합니다.
- **출처(2026-11-29 확인):**
  - Cloudflare Pages 한도: https://developers.cloudflare.com/pages/platform/limits/
  - Geofabrik 한국 추출물 크기(약 279MB): https://download.geofabrik.de/asia/south-korea.html

### 길 5. 상용 OSM 벡터 타일 API (MapTiler / Stadia Maps / Mapbox)
- **제공자:** **MapTiler**, **Stadia Maps**, **Mapbox**.
- **요금·한도·약관:**
  - **MapTiler:** Free($0, 월 10만 요청·5천 세션)는 **비상업·테스트 전용(상업 금지)**, MapTiler 로고 필수. 상업용 **Flex $30/월**(약 4.2만 원; 기본 50만 요청·2.5만 세션, 초과 1천 요청당 $0.15 / 1천 세션당 $2.50). **영상·게임용 내보내기는 별도 영업 문의·상업 약관 확인 필요**, 서버 프록시·대량 캐싱 금지.
  - **Stadia Maps:** Free($0, 월 20만 크레딧)는 **상업 이용 엄격 금지**. 상업용 **Starter $20/월**(100만 크레딧), **Standard $80/월**(750만), **Pro $250/월**(2,500만). 기기 오프라인 캐시는 **유료 플랜에서 기기당 100MB 이하·HTTP 캐시 헤더 준수 시**에만 제한 허용.
  - **Mapbox:** 웹 Map Loads 월 5만 회 무료(또는 직접 Vector Tiles API 월 20만 회 무료). 단 **약관상 호스팅 타일을 Mapbox 공인 렌더러(Mapbox GL 등) 밖에서 자체 캔버스로 그리는 행위 제한**, 오프라인 캐시 6,000타일 상한, 영상 프레임 생성은 별도 약관/Static API 검토 필요.
  - 요약: 자체 그리기 △(MapTiler/Stadia 가능, Mapbox 사실상 불가) / 폰 장기 캐시 △~❌ / 영상·SNS 공유 △(MapTiler 영상 조항 확인 필요) / 상업 이용 ✅(유료만).
- **필요 표기:** `© OpenStreetMap contributors` + 제공자 표기/로고(`© MapTiler`, `© Stadia Maps`, Mapbox 로고).
- **코드 변경량:** 중간(MapTiler/Stadia는 MVT 해독기 ~350줄; Mapbox는 Mapbox GL SDK 도입으로 `mapdraw.js` 대규모 개편).
- **위치 노출:** 해외 상용 지도사(스위스/미국)에 `IP + API 키 + 타일 좌표` 전송(개인정보 국외 이전 고지 필수).
- **비용(타일 9개/요청, 월 3회/인 기준 — Stadia/MapTiler 기준):**
  - 출시 전: $0(테스트 한정).
  - 1천 명(월 2.7만 타일): **MapTiler $30/월 / Stadia $20/월**(무료 플랜 상업 금지!).
  - 1만 명(월 27만 타일): **MapTiler $30/월 / Stadia $20/월**.
  - 10만 명(월 270만 타일): **MapTiler ~$360/월 / Stadia $80/월**(`[추정]`, 크레딧·세션 산정 방식에 따라 변동).
- **만드는 기간:** 4~6일(Mapbox는 2주+).
- **큰 위험:** 출시 첫날부터 월 $20~$30 고정비 발생, 인증 **영상·SNS 공유**가 약관 회색지대, 기기 IndexedDB 영구 캐시 제한.
- **출처(2026-11-29 확인):**
  - MapTiler 요금·약관: https://www.maptiler.com/cloud/pricing/ , https://www.maptiler.com/terms/
  - Stadia Maps 요금·캐시 정책: https://docs.stadiamaps.com/pricing/ , https://docs.stadiamaps.com/terms/
  - Mapbox 요금·약관: https://www.mapbox.com/pricing , https://www.mapbox.com/legal/tos

### 길 6. 공개·준상용 그림(래스터) 타일 (OSM `tile.openstreetmap.org` / CARTO Basemaps)
- **제공자:** OSMF 표준 타일(`tile.openstreetmap.org`), **CARTO Basemaps**(`basemaps.cartocdn.com`).
- **요금·한도·약관:**
  - **OSM 표준 타일:** 무료이나 **대량 다운로드·오프라인 선저장 금지, 상업·다수 이용자 앱은 자체/상용 서버 이용 권고, 사전 통보 없이 차단 가능, 고유 User-Agent 필수**.
  - **CARTO Basemaps:** API 키 발급 필수. 비상업 월 500만 타일, **상업 월 100만 타일 무료**, 초과 유료. 표기 `© OpenStreetMap contributors, © CARTO`.
  - 자체 그리기 ❌(이미 완성된 PNG 그림) / 폰 장기 캐시 ❌(OSM 대량 금지) / 영상·SNS 공유 △(CORS 확인 필요) / 상업 이용 ❌(OSM)·✅(CARTO).
- **필요 표기:** `© OpenStreetMap contributors` (+ `© CARTO`).
- **코드 변경량:** 중간(`mapdraw.js`의 `drawOsm`·`drawNames`를 버리고 타일 PNG 이어 붙이기 + 색 보정 필터로 교체).
- **위치 노출:** OSMF 또는 CARTO(미국/스페인)에 `IP + Z15~16 타일 좌표`(글자 선명도를 위해 높은 확대가 필요해 **1km보다 훨씬 좁은 수백 m 단위 위치 노출 위험**).
- **비용:** OSM 불가 / CARTO: 출시 전~1만 명 $0, 10만 명(월 270만~500만 타일) 유료 플랜 전환 필요(금액 공개표 미확인 `[확인 못 함]`).
- **만드는 기간:** 3~5일.
- **큰 위험:** **러니의 핵심 매력인 ‘게임풍 지도 디자인’이 완전히 깨짐.** 캔버스 확대 시 글자가 뭉개지고, 타일 이미지 CORS·고배율 위치 노출 문제도 큽니다.
- **출처(2026-11-29 확인):**
  - OSMF Tile Usage Policy: https://operations.osmfoundation.org/policies/tiles/
  - CARTO Basemaps 약관·GitHub: https://docs.carto.com/ , https://github.com/CartoDB/basemap-styles

### 길 7. Overture Maps 공개 데이터 + 자체 PMTiles 가공
- **제공자:** **Overture Maps Foundation**(리눅스 재단 산하; AWS·Azure 공개 버킷에 GeoParquet 배포) → 자체 변환 후 Cloudflare R2 호스팅.
- **요금·한도·약관:** 데이터 무료. 테마 스키마 CC-BY 4.0, GERS ID는 CDLA-Permissive-2.0. 단 도로(`transportation`)·건물 일부가 OSM 기반이므로 **ODbL 준수 여전히 필요**.
  - 자체 그리기 ✅ / 폰 캐시 ✅ / 영상·SNS 공유 ✅ / 상업 이용 ✅.
- **필요 표기:** `© OpenStreetMap contributors`, `Overture Maps Foundation` (+ 건물 원천 Microsoft/Google 등 출처 고지).
- **코드 변경량:** 중~대(GeoParquet → DuckDB/Tippecanoe → PMTiles 자체 ETL 파이프라인 구축 + 앱 MVT 해독기).
- **위치 노출:** 길 3과 동일(우리 R2).
- **비용:** 길 3과 동일(출시 전~1만 명 $0, 10만 명 ~$7/월).
- **만드는 기간:** 2~3주(데이터 가공 파이프라인 복잡, 공원·산책로·한국어 지명 매핑 검증 부담).
- **큰 위험:** 한국 대도시 건물·간선도로는 좋지만, 러너에게 중요한 **공원 안 산책로·한강 자전거길·한국어 도로명/동네명 세밀도**가 순수 OSM 대비 엇갈릴 수 있고, 가공 파이프라인이 1월 일정에 너무 무겁습니다.
- **출처(2026-11-29 확인):**
  - Overture Maps 공식 문서·출처: https://docs.overturemaps.org/ , https://overturemaps.org/

### 길 8. 한국 정부 공간정보 (브이월드 VWorld WMTS·WFS / 국토지리정보원 수치지도)
- **제공자:** 국토교통부·국토지리정보원 **브이월드(VWorld)**.
- **요금·한도·약관:** 기본 무료, 상업 이용 허용(인증키·도메인 등록 필요; 일부 API 일 4만 건 등 호출 한도).
  - **치명적 법률 제약:** 「공간정보의 구축 및 관리 등에 관한 법률」 제16조에 따라 국가 기본측량성과(1:5,000 수치지도 등)는 국토교통부장관 허가 없이 **국외 반출 금지**. 브이월드 데이터를 내려받아 **Cloudflare(해외 서버)에 올려 캐싱하거나 가공 배포하면 위법 소지**가 큽니다.
  - 자체 그리기 △(WFS 벡터는 무겁고 느림, WMTS는 그림) / 폰 저장·해외 서버 캐시 ❌(국외 반출·약관 위험) / 영상·SNS 공유 `[확인 못 함]`(원문 조항 확인 필요) / 상업 이용 ✅(국내 한정).
- **필요 표기:** 국토지리정보원/브이월드 출처 표기.
- **코드 변경량:** 큼(WFS XML/GeoJSON 파서 또는 WMTS 합성, 도메인 인증 처리).
- **위치 노출:** 국내 정부 서버에 `IP + 요청 영역/좌표`(국내 서버라 국외 이전 부담은 줄어듦).
- **비용:** 무료(단 일일 한도 초과 시 증설 신청 필요).
- **만드는 기간:** 1~2주.
- **큰 위험:** **해외 데이터 전무**(말레이시아·일본·유럽 불가), WFS 응답 지연·장애 이력, 공간정보 국외 반출 규정과 Cloudflare 인프라 충돌.
- **출처(2026-11-29 확인):**
  - 브이월드 오픈API: https://www.vworld.kr/
  - 공간정보의 구축 및 관리 등에 관한 법률 제16조: https://www.law.go.kr/

### 길 9. 국내 상용 지도 (네이버 클라우드 Maps · 카카오맵 API)
- **제공자:** **네이버 클라우드 플랫폼(NCP) Maps**, **카카오디벨로퍼스 카카오맵**.
- **요금·한도·약관:**
  - **NCP 신규 Maps:** 대표 계정 1개 한정 **Web Dynamic Map 월 600만 건 무료**(초과 건당 0.1원), **Static Map 월 300만 건 무료**(초과 건당 2원). *(구 AI NAVER API 지도 무료는 종료됨.)*
  - **카카오맵:** 계정 내 첫 활성화 앱 1개에 **지도 SDK 일 30만 건 무료**(초과 건당 0.1원), 로컬 API 일 10만 건 무료. 상업 이용 가능.
  - **약관 치명타:** 두 서비스 모두 **원시 벡터 데이터 추출·기기 저장(캐싱) 엄격 금지**, **제공자 SDK 밖 자체 캔버스 그리기 불가**, 동적 지도 화면을 임의로 캡처·가공해 배포하는 행위는 저작권·약관 위반 소지가 큽니다(네이버는 정적 이미지는 `Static Map` 사용을 안내하나, 움직이는 **인증 영상·GIF 생성**과 게임풍 커스텀에는 부적합).
- **필요 표기:** 네이버/카카오 공식 로고·저작권 고정 노출(제거·가림 금지).
- **코드 변경량:** 매우 큼(`mapdraw.js` 전면 폐기, 제공자 JS SDK 위에 경로·캐릭터 오버레이 재구현, 영상 녹화 CORS/Tainted Canvas 난관).
- **위치 노출:** 국내 사업자(네이버·카카오)에 `IP + 요청 중심좌표·줌`(국내 처리라 국외 이전은 피함).
- **비용:** 1천~10만 명 한국 내 월 30만~300만 호출 수준은 무료 한도 내 **0원** 가능(단 대표 계정 1개 조건).
- **만드는 기간:** 2~3주(영상 내보내기까지 맞추면 더 소요).
- **큰 위험:** **해외 지도 미지원**(여행 달리기·해외판 불가), **러니 특유의 게임풍 캔버스·영상 인증 구조와 정면 충돌**, 약관상 저장·재가공 금지.
- **출처(2026-11-29 확인):**
  - 네이버 클라우드 Maps 소개·요금: https://www.ncloud.com/product/applicationService/maps
  - 카카오디벨로퍼스 약관·쿼터: https://developers.kakao.com/terms/latest/ko/site-policies

### 길 10. 글로벌 상용 지도 (Google Maps Platform)
- **제공자:** **Google Maps Platform**(Dynamic Maps JS / Maps Static API / Map Tiles API).
- **요금·한도·약관:**
  - 2025년 3월 개편으로 통합 $200 크레딧이 폐지되고 **SKU별 월 무료 한도** 적용: Essentials(Dynamic Maps JS, Static Maps 등) **월 10,000회 무료**, 초과 시 Dynamic Maps 약 $7/1,000회(Static Maps는 별도 단가).
  - **약관(3.2.3절):** **캐싱 엄격 금지(No Caching)**, **추출·스크래핑 금지(No Scraping)**, 구글 데이터로 독자 지도 그리기 금지, 정적 이미지 재호스팅·무단 영상 라이브러리화 제한, 구글 로고·출처 필수.
  - 자체 그리기 ❌ / 폰 저장 ❌ / 영상·SNS 공유 ❌~△(구글 공식 UI 외 캔버스 추출 제한) / 상업 이용 ✅(유료).
- **필요 표기:** Google 로고 및 데이터 제공자 저작권.
- **코드 변경량:** 매우 큼(`mapdraw.js` 전면 교체).
- **위치 노출:** 구글(미국)에 `IP + API 키 + 정확한 요청 좌표`.
- **비용(Dynamic Maps 월 12회/인 — 캐시 금지라 매 러닝마다 호출 필요!):**
  - 출시 전: $0(월 1만 회 내).
  - 1천 명(월 1.2만 회): ~$14/월.
  - 1만 명(월 12만 회): **~$770/월(약 108만 원/월)**.
  - 10만 명(월 120만 회): **~$6,000+/월(약 840만 원+/월)**(`[추정]`, 볼륨 할인 전).
- **만드는 기간:** 2~3주.
- **큰 위험:** 비용 폭탄(캐시 금지), 한국 상세 지도 품질 제약(국외 반출 규제로 일부 상세도 낮음), 게임풍 캔버스·영상 인증 불가.
- **출처(2026-11-29 확인):**
  - Google Maps Platform 요금·약관: https://mapsplatform.google.com/pricing/ , https://cloud.google.com/maps-platform/terms

### 길 11. 앱 내장 / 스토어 자산 팩 오프라인 지도 (Play Asset Delivery · iOS ODR)
- **제공자:** OSM 사전 가공본 → **Google Play Asset Delivery(PAD)**(안드로이드 무료 호스팅) / 추후 Apple On-Demand Resources(iOS).
- **요금·한도·약관:** 구글 플레이 개발자 계정 외 추가 전송비 **0원**. PAD 개별 팩 최대 1.5GB, 설치 시(install-time) 누적 최대 4GB, 자동 후속(fast-follow)·요청 시(on-demand) 누적 최대 30GB. OSM ODbL 준수 시 상업·저장·자체 그리기·영상 공유 모두 ✅.
- **필요 표기:** `© OpenStreetMap contributors`.
- **코드 변경량:** 중간(안드로이드 네이티브 PAD 브리지 플러그인 추가 + 로컬 파일 읽기, `mapdraw.js` 유지).
- **위치 노출:** **완벽한 0!** 한국 전체 지도가 폰 안에 있으므로 달린 뒤 **어느 서버에도 위치·타일 요청이 전혀 나가지 않음**(국외 이전·위치정보법 리스크 사실상 소멸).
- **비용:** 출시 전~10만 명 **$0/월**(구글·애플 스토어 무료 배포).
- **만드는 기간:** 1.5~2.5주(Capacitor 네이티브 PAD 연동 + iOS 별도 ODR 분기 필요).
- **큰 위험:** ① **앱 설치 용량 급증**(한국 전체 200~350MB 추가 시 설치 전환율 하락), ② **해외판·여행지 확장 불가**(전 세계 100GB를 앱에 넣을 수 없음), ③ 지도 갱신마다 스토어 빌드 재심사 필요, ④ Capacitor 웹뷰·iOS 공통 구조가 깨지고 네이티브 의존도 증가.
- **출처(2026-11-29 확인):**
  - Google Play Asset Delivery 한도: https://developer.android.com/guide/playcore/asset-delivery

### 길 12. 이용자 선택형 “동네·도시 팩 미리 받기” (시·도 / 대도시권 단위 정적 팩)
- **제공자:** OSM 사전 가공 → 시·도/대도시권별 `.pmtiles` 또는 압축 팩(예: 수도권 80MB, 부산·경남 40MB, 제주 15MB, 도쿄 70MB `[추정]`) → **우리 Cloudflare R2/Pages**.
- **요금·한도·약관:** R2 무료(10GB 저장, 이그레스 $0) 내 수십 개 주요 도시 팩 호스팅 가능. OSM ODbL 준수 시 모든 쓰임새 ✅.
- **필요 표기:** `© OpenStreetMap contributors`.
- **코드 변경량:** 중~대(도시 선택·다운로드 진행률·용량 관리 UI + OPFS/네이티브 파일 저장 + 로컬 PMTiles 리더).
- **위치 노출:** **사실상 0(광역 수준)!** 서버는 GPS를 모르고 이용자가 직접 누른 “수도권” 같은 큰 권역 이름만 압니다.
- **비용:** 출시 전~10만 명 **$0/월**(R2 이그레스 0원, 팩 전체 받기라 Class B 읽기 횟수도 극소).
- **만드는 기간:** 1.5~2주.
- **큰 위험:** **사용자 경험(UX) 마찰.** 뛰고 1~3분 안에 인증하려는 생활 러너에게 “먼저 80MB 도시 팩을 받으세요”라고 요구하면 이탈이 크고, 팩 목록에 없는 소도시·갑작스런 출장지에서 실패합니다. **주 공급보다는 2~3단계의 선택형 ‘오프라인·극강 프라이버시 모드’로 결합할 때 빛납니다.**
- **출처(2026-11-29 확인):**
  - Cloudflare R2 요금: https://developers.cloudflare.com/r2/pricing/

### 길 13. 자체 상시 VPS 서버 (Hetzner 등 + Martin / TileServer-GL 또는 자체 Overpass)
- **제공자:** **Hetzner Cloud**(독일/핀란드 등; CX23 2vCPU/4GB RAM/40GB SSD **€5.49/월**, CAX11 ARM **€5.99/월**; VAT 별도) + 오픈소스 타일 서버(Martin, TileServer-GL) 또는 자체 Overpass.
- **요금·한도·약관:** OSM ODbL만 준수하면 모든 쓰임새 ✅.
  - 단 **자체 Overpass**는 한국만 돌려도 RAM 4~8GB·SSD 20~50GB, 전 세계는 **RAM 32GB+·SSD 200~300GB**가 필요해 저가 VPS 불가. 반면 **Martin + PMTiles/MBTiles**는 가볍지만 여전히 서버 보안 패치·모니터링·장애 대응을 1인이 떠안아야 합니다.
- **필요 표기:** `© OpenStreetMap contributors`.
- **코드 변경량:** 중간(길 2·3과 같은 MVT 해독기; 자체 Overpass면 URL 1줄).
- **위치 노출:** 우리 VPS(유럽)에 `IP + 타일 좌표`(국외 이전 + 위치정보법 검토 필요).
- **비용:** 출시 전부터 **€5.49/월(약 8,300원/월)** 고정비, 전 세계(120GB 디스크+트래픽) 확장 시 **€15~€30/월(약 2.3~4.5만 원/월)**(`[추정]`).
- **만드는 기간:** 1~2주(서버 구축·HTTPS·자동 복구·모니터링 포함).
- **큰 위험:** **1인 기획자 + AI 체제에서 ‘24시간 서버 운영 부담’**이 가장 큰 독입니다. 서버가 없는 R2(길 3)가 더 싸고 빠르며 잠들어도 안 죽습니다.
- **출처(2026-11-29 확인):**
  - Hetzner Cloud 가격: https://www.hetzner.com/cloud/
  - Overpass 하드웨어 요구사양: https://wiki.openstreetmap.org/wiki/Overpass_API/Installation

### 길 14. 지도 없는 순수 그래픽 / 고도·절차적 게임 월드 표현
- **제공자:** 외부 지도 없음(지금 [mapdraw.js](../app/run/lib/mapdraw.js#L184-L218)의 격자 배경을 등고선·시간대 하늘·길 모양 기반 게임 풍경으로 고도화).
- **요금·한도·약관:** 완전 무료, 외부 약관·출처 표기 의무 없음.
- **코드 변경량:** 중(새 아트·그래픽 로직 개발, 기존 지도 데이터 계층 불필요).
- **위치 노출:** **완벽한 0.**
- **비용:** 영구 0원.
- **만드는 기간:** 1~2주.
- **큰 위험:** **제품 가치 훼손.** 러너들이 인스타 스토리·단톡방에 인증할 때 “오늘 한강/올림픽공원/도쿄 황거 뛰었다”는 **실제 장소 맥락(강·공원·도로명·지명)**이 없으면 공유 매력이 크게 떨어집니다. 주 방식이 아니라 **오프라인·동의 거부·장애 시 최종 안전망**으로 두어야 합니다.

*(참고: GitHub Pages/Releases에 지도 파일을 직접 호스팅하는 길도 검토했으나, GitHub Pages는 저장소·사이트 1GB 및 월 100GB 소프트 대역폭 제한이 있고 비웹사이트·상업 대용량 파일 호스팅을 약관상 금지하므로 정식 후보에서 제외했습니다. 출처: https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages , 2026-11-29 확인.)*

---

## 3. 판단 기준 1~8 점수표

기준 중요도 순서(1→8)에 맞춰 각 항목 **5점 만점**으로 평가했습니다. (가중 합계 = 기준 1·2·3 각 ×2, 기준 4·5·6·7·8 각 ×1, **총 55점 만점**)

| 후보 길 | 1. 1월 전 구현 (×2) | 2. 한국+여행 안정성 (×2) | 3. 위치 보호 (×2) | 4. 초기 0원 | 5. 코드 보존 | 6. 해외 확장 | 7. 10만 명 비용·손 | 8. 허가·약관·법 | **가중 총점 (/55)** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **★ 추천: 길 3(R2 PMTiles) + 길 2(OpenFreeMap 폴백)** | **5** | **5** | **4.5** | **5** | **4.5** | **5** | **5** | **4.5** | **52.5** |
| **길 3 단독** (R2 PMTiles — 한국→전세계) | 4.5 | 4.5 | 4.5 | 4.5 | 4.5 | 5 | 5 | 4.5 | **50.5** |
| **길 2 단독** (OpenFreeMap 공개 벡터 타일) | 5 | 4 | 4 | 5 | 4.5 | 4.5 | 4.5 | 4 | **48.5** |
| **길 4** (Pages Z13 한국 정적 `compact.json.gz`) | 5 | 2.5 | 4.5 | 5 | 5 | 1 | 5 | 4.5 | **44.5** |
| **길 12** (이용자 선택형 도시 팩 미리 받기) | 3.5 | 3.5 | 5 | 5 | 4.5 | 3.5 | 4.5 | 5 | **46.5** |
| **길 11** (앱 내장 / Play Asset Delivery) | 3 | 2.5 | 5 | 5 | 4.5 | 1.5 | 4.5 | 5 | **41.5** |
| **길 5** (상용 OSM: MapTiler / Stadia) | 4.5 | 5 | 3.5 | 2 | 4 | 4.5 | 2.5 | 3 | **42.0** |
| **길 13** (자체 상시 VPS 서버) | 3.5 | 4 | 4 | 2 | 4.5 | 4 | 2.5 | 4 | **40.0** |
| **길 7** (Overture Maps 자체 가공) | 2.5 | 4 | 4.5 | 4.5 | 4 | 4.5 | 4.5 | 4 | **43.5** |
| **길 14** (지도 없음·추상 그래픽) | 4 | 2 | 5 | 5 | 3 | 5 | 5 | 5 | **45.0** |
| **길 6** (그림 타일: OSM / CARTO) | 4.5 | 3.5 | 2.5 | 4 | 2 | 4 | 3 | 2.5 | **36.5** |
| **길 9** (네이버·카카오맵) | 2.5 | 2 | 3 | 4.5 | 1 | 1 | 4 | 2 | **27.5** |
| **길 8** (브이월드 한국 정부) | 3 | 2 | 3.5 | 5 | 2.5 | 1 | 3 | 2 | **30.5** |
| **길 1** (공개 Overpass 보수) | 5 | 1 | 3.5 | 5 | 5 | 2 | 1 | 1.5 | **33.5** |
| **길 10** (Google Maps Platform) | 2.5 | 4 | 2.5 | 3.5 | 1 | 4.5 | 1 | 1.5 | **29.5** |

---

## 4. 최선의 길 한 가지와 단계 계획

### 추천 아키텍처: **“단일 순수 JS MVT(OpenMapTiles z14) 엔진 + Cloudflare R2 PMTiles(1차) + OpenFreeMap(여행지·비상 폴백)”**

핵심 설계는 **앱이 ‘어디서 받느냐’와 ‘어떻게 그리느냐’를 완전히 분리**하는 것입니다.

1. **앱 안 데이터 규격 통일 (OpenMapTiles 스키마, Z14 벡터 타일):**
   - 왜 Protomaps 기본 스키마(Tilezen) 대신 **OpenMapTiles 스키마(Z14)**로 통일하는가?
     - 공식 문서 확인 결과, Protomaps Basemaps v4는 **Z14에서 건물이 뭉뚱그려져 합쳐져 있고, 개별 건물 모양은 Z15부터** 나옵니다. 그런데 서울에서 Z15 타일은 가로 **0.97km**로 작아져 타일 요청 수가 4배로 늡니다.
     - 반면 **OpenMapTiles 스키마**는 **Z14(서울 기준 1.94km×1.94km)**에 개별 건물(`building`), 도로(`transportation`), 도로명(`transportation_name`, `name:ko`), 공원·녹지(`park`, `landcover`), 물·하천(`water`, `waterway`), 지명(`place`)이 **전부** 들어 있습니다.
     - 그리고 **OpenFreeMap**이 바로 이 OpenMapTiles 스키마(Z14)를 씁니다! 따라서 우리 R2에 올릴 `south-korea.pmtiles`도 **GitHub Actions(무료 8GB RAM 러너)**에서 **Planetiler(OpenMapTiles 프로파일)**로 뽑아 올리면, **우리 R2와 OpenFreeMap이 100% 똑같은 스키마**를 쓰게 되어 앱 안 변환 코드가 단 하나로 끝납니다!
2. **클라이언트 변경 핵심 (외부 빌드·라이브러리 없음):**
   - 새 모듈 `app/run/lib/mvtcompact.js`(약 350~450줄):
     - 초경량 순수 JS Protobuf/MVT v2 해독기(약 150줄) + 브라우저 내장 `DecompressionStream('gzip')` 압축 해제.
     - OpenMapTiles 층 → 기존 `compact v1` 7개 층 + `names.roads` / `names.places` 매핑(약 150줄).
     - 경량 PMTiles v3 헤더·디렉터리 리더(약 150줄, 외부 패키지 없이 순수 JS 구현 또는 MIT 라이선스 단일 파일 벤더링).
   - [mapdraw.js](../app/run/lib/mapdraw.js#L278-L293) **미세 보완(약 25줄):** 벡터 타일은 큰 강(한강)·큰 공원(올림픽공원)을 타일 가장자리에서 잘라 담습니다. 지금 `drawOsm`의 `area()`는 면을 채운 뒤 테두리 선(`stroke`)을 그리는데, 타일 경계선을 그대로 그리면 강 한가운데 직선 이음새가 보입니다. 타일 경계(`0` 또는 `extent`) 위에 놓인 선분만 테두리 그리기에서 건너뛰면 기존 게임풍을 100% 유지하면서 이음새가 사라집니다.
   - [mapstore.js](../app/run/lib/mapstore.js#L4): `CACHE_LIMIT = 8`을 **24개(또는 약 25MB)**로 확장.
   - [map-consent.js](../app/run/lib/map-consent.js): **수정 0줄(그대로 유지)**.
   - Capacitor 설정: `appendUserAgent: 'Runee/1.0 (+https://ronlee.kr)'` 추가(OpenFreeMap 약관 준수).
3. **공급 우선순위(폭포수 폴백):**
   - `① 앱 내장 견본 지도` → `② 폰 IndexedDB 캐시` → `③ 우리 Cloudflare R2 (south-korea.pmtiles, 한국 영역일 때)` → `④ OpenFreeMap (해외 여행지 또는 R2 장애 시)` → `⑤ 실패 시 기존 격자 배경`.
4. **네트워크·도메인 연결(`ronlee.kr` Netlify DNS 유지):**
   - `ronlee.kr` 도메인 전체를 Cloudflare로 옮길 필요가 없습니다. 이미 CNAME으로 연결된 `runee-assets.ronlee.kr`(또는 Netlify DNS에 `maps.ronlee.kr` CNAME 1줄 추가한 새 Cloudflare Pages 프로젝트)에 **Pages Function(약 40줄)**을 두고 **R2 버킷 바인딩**으로 `Range: 206 Partial Content` + `CORS` + `Cache-Control: public, max-age=604800` 응답을 내려 줍니다.

---

### 단계별 실행 계획 (누가 · 며칠)

#### 1단계: 2027-01 첫 주 비공개 시험 전 (목표: 2026-12-01 ~ 12-18, 실질 작업 약 7~9일)
*※ 만약 사용자가 1월 시험 전까지 R2 카드 등록을 보류하고 싶다면, 아래 `1-4`를 2단계로 미루고 1단계는 **OpenFreeMap 1차**만으로 먼저 12명 시험을 통과한 뒤 2단계에 R2 주소만 켤 수 있습니다.*

| 순서 | 할 일 | 담당 | 소요 | 완료 기준 |
| :---: | :--- | :---: | :---: | :--- |
| 1-1 | Cloudflare R2 활성화 여부·도메인(`runee-assets` 공용 vs `maps.ronlee.kr`)·GitHub 저장소 권한 결정 | **사람(사용자)** | 0.5일 | 결정 확정 및 R2 버킷 생성 |
| 1-2 | GitHub Actions 워크플로 작성: Geofabrik `south-korea-latest.osm.pbf` → Planetiler(OpenMapTiles z0~z14) → `south-korea.pmtiles` 생성·R2 업로드 | **개발 방(AI)** | 1.5일 | 한국 PMTiles 실측 크기·품질 확인 |
| 1-3 | Cloudflare Pages Function(`Range 206` + `CORS` + R2 바인딩) 작성·배포 | **개발 방(AI)** + **사용자(배포 승인)** | 1일 | `curl -I -r 0-127`로 `206` 및 `CORS` 확인 |
| 1-4 | 순수 JS `mvtcompact.js`(MVT 해독 + OpenMapTiles→`compact v1` + PMTiles 리더 + 위도 적응형 3×3 대칭 블록 요청기 + OpenFreeMap 폴백) 구현 | **개발 방(AI)** | 3일 | 단위 테스트 통과, 여의도·올림픽공원·종로 3곳 기존 견본과 육안 비교 |
| 1-5 | [mapdraw.js](../app/run/lib/mapdraw.js) 타일 경계선 제외 패치 + [mapstore.js](../app/run/lib/mapstore.js) 캐시 상한 확대 + Capacitor `appendUserAgent` 설정 | **개발 방(AI)** | 1일 | 강·공원 이음새 없음 확인, 인증 그림·영상 정상 생성 |
| 1-6 | 실기기 검증(한국 도심·지방 + 말레이시아 KL 좌표 모의·실측), 개인정보 처리방침 국외 이전 칸 채우기 | **사람(사용자)** + **AI** | 1~2일 | 1초 이내 지도 로딩, 실패율 0% 확인 |

#### 2단계: 2027-02 첫 주 안드로이드 정식 출시 전 (2027-01 중순 ~ 01 말, 약 4~5일)
| 순서 | 할 일 | 담당 | 소요 | 완료 기준 |
| :---: | :--- | :---: | :---: | :--- |
| 2-1 | KISA 위치정보지원센터(`lbsc.kr`)에 위치정보법 제9조 신고 대상 여부 공식 질의 및 필요 시 신고 완료 | **사람(사용자)** | 1~2일(행정 대기 별도) | 회신 보관 또는 신고 필증 확보 |
| 2-2 | 비공개 시험자 12명 로그 기반 점검: 한국어 도로명·신도시 공원 누락 보완, 메모리·디코딩 속도(중저가 안드로이드) 튜닝 | **개발 방(AI)** | 2일 | 디코딩 300ms 이하, 크래시 0건 |
| 2-3 | OSM ODbL 출처 고지 완비(인증 그림·영상 구석 `© OpenStreetMap contributors` + 앱 정보 화면에 `openstreetmap.org/copyright` 링크) | **개발 방(AI)** | 0.5일 | OSMF 가이드라인 체크 통과 |
| 2-4 | GitHub Actions 분기별(3개월마다) `south-korea.pmtiles` 자동 갱신 스케줄 설정 | **개발 방(AI)** | 0.5일 | 무중단 파일 교체 절차 검증 |

#### 3단계: 아이폰 확장 및 해외판 출시 전 (출시 반응 확인 후, 약 4~6일)
| 순서 | 할 일 | 담당 | 소요 | 완료 기준 |
| :---: | :--- | :---: | :---: | :--- |
| 3-1 | R2에 **전 세계 `planet.pmtiles`**(또는 주요 시장 권역별 추출본: 일본·동남아·북미·유럽 합계 10~80GB) 업로드, OpenFreeMap 의존도를 ‘비상 백업’으로 축소 | **개발 방(AI)** + **사용자(월 $1~2 승인)** | 2일 | 전 세계 자사 R2 1차 응답 확인 |
| 3-2 | 다국어 지명 우선순위 분기(`name:ko` → 현지 `name` / 영어 `name:en`, 사용자 언어 설정 연동) | **개발 방(AI)** | 1일 | 한국·일본·유럽·말레이시아 지명 자연 표시 |
| 3-3 | 선택 기능 추가: “여행지·동네 팩 Wi-Fi 미리 받기”(길 12 결합) 및 R2 요청량 월 300만 초과 시 Workers Paid($5/월) 전환 알림 | **개발 방(AI)** + **사용자** | 2~3일 | 비행기 모드에서도 인증 지도 작동 |

---

## 5. 이 추천이 틀리게 되는 조건과 갈아탈 길

| 추천이 깨지는 상황(트리거) | 왜 문제가 되나 | 즉시 갈아탈 길(코드 재작성 최소화) |
| :--- | :--- | :--- |
| **1. OpenFreeMap 중단·속도 저하·약관 변경** | 해외 여행지 폴백이 끊김 | 앱이 이미 표준 MVT를 읽으므로 ① R2에 **전 세계 `planet.pmtiles`**(월 ~$1.5)를 앞당겨 올리거나, ② 타일 URL 1줄만 **VersaTiles** 또는 **Stadia Starter($20/월)** / **MapTiler Flex($30/월)**로 교체. |
| **2. Cloudflare R2·Workers 무료 축소 또는 일 10만 요청 초과** | Pages Functions가 429 차단 | ① 월 10만~300만 일일 요청 구간은 **Workers Paid($5/월)** 전환이 최단. ② Cloudflare 자체가 불리해지면 `.pmtiles` 파일은 표준 정적 파일이므로 **Backblaze B2** 또는 **Hetzner VPS(€5.49/월) + Nginx/Martin**으로 파일만 복사해 URL 1줄 변경. |
| **3. `south-korea.pmtiles` 9타일 디코딩이 저가폰에서 너무 느리거나 용량 과다** | 인증 화면 열릴 때 버벅임(1초 초과) | ① Planetiler 빌드 프로파일에서 `runee`에 안 쓰는 층(POI, 경계선, 3D 높이, 외국어 태그)을 빼 **커스텀 경량 PMTiles**(한국 100MB 이하 `[추정]`) 생성. ② 그래도 무거우면 한국은 **길 4(Z13 `compact.json.gz` on Pages)**로 전환(폰 디코딩 0ms). |
| **4. 위치정보법 제9조 유권해석상 우리 서버(R2/Functions)의 타일 요청이 ‘신고 대상’ 판정 + 신고 부담 회피 원함** | 미신고 운영 시 법적 처벌 리스크(3년 이하 징역·3천만 원 이하 벌금) | ① 개인사업자 요건이 되면 `lbsc.kr` 무료 신고 진행이 정공법. ② 신고 자체를 피해야 한다면 한국 기본 공급을 **길 11(Play Asset Delivery 오프라인 팩)** 또는 **길 12(이용자 수동 선택 시·도 팩)**로 전환해 우리 서버로 가는 위치 유래 요청을 0으로 만듦. |
| **5. 이용자 폭증(10만 → 50만+ MAU)** | Workers/R2 호출 수 급증 | ① Cloudflare 엣지 캐시(Z14 타일은 같은 도시 러너가 공유하므로 캐시 적중률 90%+ 기대)를 활성화해 R2 원본 읽기 대폭 절감. ② 단골 러너에게 시·도 오프라인 팩(길 12)을 권장해 상시 API 호출을 단발성 다운로드로 흡수. |
| **6. 한국 신도시·공원 산책로 OSM 누락 불만 다발** | 인증 지도가 휑해 보임 | ① OSM에 직접 빠진 공원·산책로 기여(며칠~1주 뒤 재빌드 반영), ② 건물·도로 빈 곳은 **Overture Maps(길 7)** 건물 레이어만 병합 빌드. |

---

## 6. 위치 노출을 지구 어디서나 지금 수준 이하로 지키는 구체적 규칙

### 먼저 고쳐야 할 현재 코드의 허점
[osmcompact.js](../app/run/lib/osmcompact.js#L203-L227)의 `coarseBboxForRoute`는 `LON_TO_LAT = Math.cos(37.5 * Math.PI / 180)`와 `cellLon = 0.0125°`를 한국 기준으로 고정해 두었습니다. 이 규칙을 그대로 해외판에 쓰면, **북위 60°(오슬로·헬싱키)**에서는 경도 0.0125°의 실제 가로폭이 **약 0.69km**로 줄어 **지금 약속한 ‘약 1.1km 칸’ 기준이 깨집니다.**

### 지구 어디서나 1.5km 이상을 보장하는 6대 규칙
Web Mercator 타일의 실제 폭은 $W(z, \phi) = \frac{40,075.017}{2^z} \cdot \cos(\phi)\text{ km}$ 입니다.

1. **위도 적응형 기준 칸(Base Cell) 규칙:**
   - **적도 ~ 위도 ±50°** (한국 37.5°: 1.94km, 말레이시아 3°: 2.44km, 도쿄 35.7°: 1.99km, 뉴욕 40.7°: 1.85km, 파리 48.9°: 1.61km): **Z14 타일 1칸**을 기준 칸으로 사용(**1.57~2.45km**, 서울 기준 면적이 기존 1.1km 칸의 **3.1배**라 집 위치 추정이 훨씬 어려움).
   - **위도 ±50° ~ ±72°** (런던 51.5°: 3.05km, 헬싱키 60.2°: 2.43km, 레이캬비크 64.1°: 2.14km): **Z13 상위 블록(Z14 타일 2×2 묶음)**을 기준 칸으로 승격(**1.51~3.14km**).
   - **위도 ±72° 이상(극지방):** **Z12 상위 블록(Z14 타일 4×4 묶음)**으로 승격.
   - *결과:* 지구상 사람이 사는 모든 지역에서 중심 칸 한 변이 **최소 1.5km 이상** 유지됩니다.
2. **경계 걸침 누출 차단(대칭 블록 규칙):**
   - 길 끝점이 닿는 타일만 고르면 “어느 타일 경계를 살짝 넘었는지”가 드러납니다. 지금 [osmcompact.js](../app/run/lib/osmcompact.js#L202)가 잘 지킨 원칙을 그대로 타일에 적용합니다.
   - 길의 **중심점(midpoint)**이 속한 기준 칸 $C$를 고른 뒤, 칸 안의 위치와 무관하게 **오직 길의 폭 + 여백**으로만 대칭 반경 $r \in \{1, 2\}$을 정해 $(2r+1) \times (2r+1)$ 대칭 블록을 요청합니다.
   - 3~10km 일반 러닝의 90%+는 **$r=1$, 즉 고정 3×3 Z14 타일 블록**(서울 기준 **5.8km × 5.8km ≈ 34km²**) 하나에 들어갑니다.
3. **요청 순서 무작위화(Order Leakage 차단):**
   - 9개 타일을 중심부터 요청하면 첫 번째 요청 타일이 곧 중심 칸임이 로그에 드러납니다. **반드시 매 요청마다 9개 타일 순서를 무작위(Fisher-Yates 섞기)로 뒤섞어** 병렬(최대 4개) 요청합니다.
4. **캐시 차집합 부분 요청 금지(가장 놓치기 쉬운 함정!):**
   - 폰 IndexedDB에 어제 뛴 동네 블록이 캐시되어 있는데, 오늘 약간 동쪽으로 더 뛰어서 캐시 바깥 2개 타일이 모자랄 때 **“모자란 2개 타일만” 추가 요청하면 안 됩니다!** 서버는 어제 9개 요청과 오늘 2개 요청을 합쳐 러너의 정확한 이동 방향과 경계를 역산할 수 있습니다.
   - **규칙:** 기존 캐시 블록이 오늘 길을 완전히 덮으면 **네트워크 요청 0회**. 덮지 못해 새로 받을 때는 **반드시 완전한 대칭 3×3 블록 전체를 한 묶음으로 새로 요청**(또는 동네 팩 전체 다운로드)합니다.
   - 대신 `CACHE_LIMIT`을 8개에서 **24~32개(약 25MB 상한)**로 늘려, 자주 뛰는 생활권·주말 공원이 한 번 캐시되면 몇 달간 네트워크 요청 자체가 발생하지 않게 합니다.
5. **미리 받기(Pre-fetch) 통제 및 동의 규칙:**
   - GPS를 백그라운드에서 읽어 몰래 주변 타일을 미리 받는 기능은 **절대 넣지 않습니다.**
   - 미리 받기는 오직 **이용자가 직접 광역(시·도·대도시권)을 선택해 누를 때**만 동작합니다.
   - [map-consent.js](../app/run/lib/map-consent.js#L15)의 **만 14세 미만 외부 전송 전면 차단**과 **최초 1회 명시적 동의** 흐름은 그대로 지킵니다.
6. **식별자 배제(IP·기기 연결 차단):**
   - 지도 요청에는 쿠키, 기기 고유번호, 광고 ID, 사용자 토큰을 절대 싣지 않습니다. `User-Agent`는 모든 이용자가 똑같은 고정 문자열(`Runee/1.0 (+https://ronlee.kr)`)만 보냅니다.
   - R2 앞단 Cloudflare Pages Function에서는 **사용자 IP와 요청 타일 좌표를 어떤 로그에도 영구 저장하지 않도록** 설정합니다.

---

## 7. 사용자·본기지가 정해야 할 것 (의사결정 체크리스트)

1. **Cloudflare R2 카드 등록 시점 (돈·계정):**
   - R2는 월 10GB·1,000만 읽기까지 영구 무료지만, 활성화하려면 **결제 수단(신용카드) 등록**이 필요합니다.
   - *선택지 A(권장):* 지금 카드 등록하고 1월 시험부터 한국 `south-korea.pmtiles` on R2로 검증(예상 청구액 0원).
   - *선택지 B(완전 무카드):* 1월 12명 시험은 OpenFreeMap 1차로 먼저 돌리고, 2월 정식 출시 직전에 R2 카드 등록·스위치 켜기.
2. **하위 도메인 구성 (인프라):**
   - 기존 `runee-assets.ronlee.kr` 아래 경로(`/maps/...`)에 Pages Function을 함께 둘지, Netlify DNS에 CNAME 1줄을 추가해 `maps.ronlee.kr`(새 Pages 프로젝트)로 분리할지 결정. *(분리하면 파일 한도·트래픽·로그 관리가 깔끔해 권장.)*
3. **한국 PMTiles 빌드 실행 위치 (PC 제약·설치):**
   - 현재 PC(여유 RAM 2~4GB, 디스크 25~34GB, 새 프로그램 설치 최소화)에서는 Planetiler/Java 설치 부담이 큽니다. **GitHub 저장소의 GitHub Actions(무료 월 2,000분, 8GB RAM)**에서 빌드하도록 허락할지 결정(공개/비공개 저장소 여부 확인 필요).
4. **개인정보 처리방침 국외 이전 고지 및 OpenFreeMap 폴백 동의 (법·약관):**
   - 처리방침의 빈 칸(받는 곳·나라)에 다음 두 곳을 적는 것에 동의할지 결정:
     - **Cloudflare, Inc.(미국)** — 한국·주요 권역 지도 정적 파일 전송(이미 `runee-assets`에 사용 중).
     - **Hyperknot Software Kft.(헝가리 / 서버 독일·EU, OpenFreeMap)** — 해외 여행지 및 비상 백업(기본 접근 로그 IP 미저장).
5. **위치정보법 제9조 확인 및 대응 방침 (법):**
   - KISA 위치정보지원센터(`lbsc.kr`)에 질의해 신고 대상이면 정식 신고할지, 아니면 신고를 피하기 위해 한국 기본 공급을 오프라인 팩(길 11·12)으로 선회할지 원칙 결정.
6. **해외판 단계 소액 월 비용 상한 합의 (돈):**
   - 향후 해외판을 열 때 전 세계 `planet.pmtiles` 호스팅비 **월 $1.5~$8(약 2,000~11,000원)** 지출 허용 여부를 미리 합의.

---

## 8. 확인 못 한 것과 확인 방법

| # | 확인 못 한 것 | 확인 방법 (소요 시간) |
| :-: | :--- | :--- |
| **1** | **사용자 Cloudflare 계정의 R2 결제 수단 등록 여부 및 GitHub 저장소 공개/비공개·무료 Actions 잔여량** | Cloudflare 대시보드 `R2` 탭 진입 및 GitHub `Settings > Billing` 확인 (2분). |
| **2** | **`south-korea.pmtiles`(OpenMapTiles z0~z14)의 정확한 실측 용량과 한국 공원 산책로·도로명(`name:ko`) 실제 품질** | GitHub Actions에서 Geofabrik `south-korea-latest.osm.pbf`로 Planetiler 시험 빌드 1회 실행 후, 여의도·올림픽공원·종로 3곳을 [mapdraw.js](../app/run/lib/mapdraw.js)에 그려 기존 견본과 육안 비교 (30분). |
| **3** | **저가 안드로이드 WebView에서의 `DecompressionStream('gzip')` 호환성 및 9타일 MVT 해독 속도** | 앱의 최소 지원 Android/WebView 버전 확인(Chrome 80+ 지원) 및 실기기에서 종로(최고 밀도) 9타일 해독 시간 프로파일링(목표 300ms 이하). 구형 지원 필요 시 초소형 순수 JS inflate(`fflate` 일부 등) 폴백 검토 (1시간). |
| **4** | **외부 Netlify DNS CNAME + Cloudflare Pages Functions 조합에서 실제 `Range: 206` 및 엣지 캐시(`Cf-Cache-Status: HIT`) 동작** | Pages Function 시험 배포 후 터미널에서 우리 도메인에만 `curl -I -H "Range: bytes=0-127"` 1회 확인(공개 서버 아님, 10분). |
| **5** | **한국 통신망(KT·SKT·LGU+) 및 말레이시아 망에서의 `tiles.openfreemap.org` 실제 응답 속도** | *(이번 조사에서는 공개 지도 서버 시험 요청 금지 규칙으로 미측정)* 1단계 개발 시 사용자가 한국·말레이시아에서 단발 정상 요청 1회로 레이턴시 측정 (5분). |
| **6** | **위치정보법 제9조 유권해석(우리 Cloudflare R2/Functions로 가는 2~6km 타일 좌표·바이트 오프셋이 ‘개인위치정보의 사업자 서버 전송’에 해당하는지)** | 한국인터넷진흥원(KISA) 위치정보지원센터(https://www.lbsc.kr/) 온라인 상담·유권해석 질의 접수 (접수 15분, 회신 3~7영업일). |
| **7** | **CARTO 유료 초과 단가 및 네이버·카카오·브이월드 이용약관의 ‘웹뷰 캔버스 재가공·인증 영상 SNS 공유’ 세부 조항 원문** | 이번 추천안은 OSM 자체 호스팅 기반이라 당장 필수는 아니나, 혹시 국내 상용 API를 백업 후보로 재검토한다면 각 사 공식 약관 전문 및 고객센터 서면 확인 필요. |
| **8** | **OSMF ODbL 영상·인스타 스토리 공유 시 출처 링크 표기 적정성** | OSMF 공식 가이드라인(https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)에 따라 정적 그림·영상 구석 `© OpenStreetMap contributors`에 더해, 공유 시 기본 추천 문구 또는 앱 정보 화면에 `openstreetmap.org/copyright`를 함께 두면 안전 구간(Safe Harbor)에 들어감 — 출시 전 최종 체크. |
