// 달리기 컷(움직일 때 첫 컷 run1b, 가운데 run-mid, 반대 걸음 run2, 반대 가운데 run-mid2) 자료 — tools/smoke/run-cuts-import.mjs 가 만든다. 손으로 고치지 않는다(세로 보정 DY는 스크립트의 DY에 적는다).
// 원본: art/전신/달리기2컷/앱용/ (그림 방, 자료.json·측정.json). 그림은 app/assets/character/whole/<id>{,-s,-mask,-cloth,-zone}.webp
// IDS: 앱에 넣은 컷 id. 여기 없는 id는 불러오지 않는다(없는 그림을 찾느라 404가 나지 않게)
// STATS: 머리 Lab 가운데 값(whole-data.js STATS와 같은 모양), CLOTH_STATS: 옷·신발 Lab(whole-cloth.js와 같은 모양)
// FOOT: [이 컷의 가장 낮은 발바닥 y, 첫 컷의 발바닥 y] (높이 1080 틀). 참고용.
// DY: 컷을 아래(+)로 옮길 값(1080 틀 px). 머리 자리가 세 컷에서 같게 그려져 있어 기본 0(발을 맞추려 옮기면 머리가 떨린다)
export const IDS = [];
export const STATS = {};
export const CLOTH_STATS = {};
export const FOOT = {};
export const DY = {};
