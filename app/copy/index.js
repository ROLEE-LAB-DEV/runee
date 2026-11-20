// app/copy: 화면 문구를 한 곳에 모은 곳(design/D1-말투기준.md, D1-문구조사표.md 7장).
//   terms.js       용어표(이름)
//   josa.js        조사 도우미
//   ko.js          상황별 문장(한도·성장·쉼·ⓘ·소개·선물·공통)
//   engine-text.js 엔진 이유 코드 → 앱 문장
//   lines.js       캐릭터 혼잣말
export * from './terms.js';
export * from './josa.js';
export * from './ko.js';
export { noticeText, reasonText, withNoticeText, withReasonText, memorialName } from './engine-text.js';
