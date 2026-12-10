// "내 인물 꾸러미" 저장소 주소 — 설정값 하나 (개발 방, 2026-11-28).
//   비워 두면('') 꾸러미를 쓰지 않는다 = 모든 옷 그림이 앱 안에 실린 것으로 동작한다(2026-11-28 전과 똑같음).
//   주소를 넣으면(예: 'https://packs.예시.kr/v1') 기본 반팔 밖의 옷 6벌·머리 소품은 고른 인물 몫만 그 주소에서 받고,
//   mobile/scripts/sync-web.mjs 가 그 그림들을 APK에서 뺀다. 올리는 절차: mobile/꾸러미-저장소-올리기.md
//   주소 끝의 '/'는 없어도 된다. 주소에는 이용자를 알아볼 값을 넣지 않는다(받는 요청은 늘 같은 주소·같은 파일 이름).
//   2026-11-29: Cloudflare Pages 프로젝트 runee-assets 에 올림. 되돌리려면 '' 로 비우고 다시 빌드한다.
export const PACK_BASE_URL = 'https://runee-assets.ronlee.kr/v1';
//   몸 꾸러미(2026-12-10): 기본 반팔의 L4~L9 그림을 APK에서 뺀 판인가. 소스에서는 늘 false(그림이 앱 안에 다 있다).
//   mobile/scripts/sync-web.mjs 가 저장소 주소가 있을 때 감싸기용 복사본(mobile/www)에서만 true로 고친다. 점검 도구는 globalThis.RUNEE_BODY_PACKED 로 덮어쓴다.
export const BODY_PACKED = false;
