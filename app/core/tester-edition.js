// 시험용 판 스위치 (2026-12-07, briefs/개발-첫업데이트-테스터보상.md).
// 비공개 시험 판은 출시 빌드(RELEASE=true)로 나가므로 RELEASE로는 시험판과 정식판을 가를 수 없다. 이 파일 하나로 가른다.
//   - TESTER_EDITION: 비공개 시험 중에 내는 판은 true. **정식 출시 판을 빌드하기 전에 false로 바꾼다**(본기지).
//     false인 판에서는 테스터 기념품을 새로 주지 않는다. 이미 받은 것(store 'tester', inventory의 첫 시험 틀)은 그대로 남는다.
//   - TESTER_UNTIL: 깜빡 잊고 true로 둔 채 정식 판을 내도 이 날(한국 날짜) 0시부터는 새로 주지 않는 안전장치.
export const TESTER_EDITION = true;
export const TESTER_UNTIL = '2027-03-01';
