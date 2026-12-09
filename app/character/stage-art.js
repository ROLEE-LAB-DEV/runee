// 외형 9단계(2026-12-09) → 그림 파일 이름의 단계 토막.
//   ART_LEVELS = 9: 그림 방의 L1~L9 그림(art/몸9단계/out → app/assets/character/). 이름 예: f-round-bob-L3-run-mask.webp
//   ART_LEVELS = 5: 9단계 그림이 들어오기 전의 임시 대응. 단계마다 가장 닮은 옛 그림 1~5(1·2·3·3·4·4·4·5·5, core/stage9.js OLD_LOOK_OF)를 쓴다.
//   9단계 그림을 넣을 때는 그림 파일과 whole-*.js 자료(art/전신/도구/recolor.py --app 이 만든다)를 L 이름으로 함께 바꾸고 이 값만 9로 올린다.
export const ART_LEVELS = 9;   // 2026-12-09: 그림 방의 L1~L9 그림을 넣었다(art/몸9단계/out)
const OLD_LOOK_OF = [1, 2, 3, 3, 4, 4, 4, 5, 5];

/** 단계(1~9) → 그림 이름 토막('1'~'5' 또는 'L1'~'L9') */
export function artToken(stage) {
  const s = Math.min(9, Math.max(1, Math.round(Number(stage) || 1)));
  return ART_LEVELS === 9 ? 'L' + s : String(OLD_LOOK_OF[s - 1]);
}
/** 그림 파일이 있는 단계 토막 전부(옷 그림이 모든 단계에 있는지 셀 때) */
export const ART_TOKENS = ART_LEVELS === 9 ? ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9'] : ['1', '2', '3', '4', '5'];
