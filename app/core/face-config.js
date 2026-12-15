// "나를 닮은 러너" 스위치 두 개 (2026-12-16, design/A18 1장).
//   FACE_ON        이 판에서 기능을 보일지. 정식·시험 판은 false(입구가 보이지 않는다).
//                  사진 시범(서버 없이 "그림 파일 가져오기"만)으로 열 때 본기지가 true로 바꾼다.
//   FACE_GATE_URL  사진을 받고 그림을 돌려주는 문지기(Cloudflare Workers) 주소. 비어 있으면 사진 보내기·자동 받기가 없다.
//                  끝 '/' 없이. 예: 'https://face.예시.kr'. 대표가 Cloudflare에 만든 뒤에만 넣는다.
// 개발·시험에서 켜는 길(출시 판에서는 듣지 않는다): 주소 뒤 ?face=1(끄기 ?face=0), ?face=local(이 PC의 시험 문지기 tools/face/local-gate.mjs, 127.0.0.1:8790).
//   점검 도구는 globalThis.RUNEE_FACE_ON / RUNEE_FACE_GATE 로 덮어쓴다.
export const FACE_ON = false;
export const FACE_GATE_URL = '';
export const LOCAL_GATE = 'http://127.0.0.1:8790';
