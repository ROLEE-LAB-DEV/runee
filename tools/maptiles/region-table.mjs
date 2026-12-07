// 권역 범위표를 앱이 바로 읽는 모듈(app/run/mapdata/regions.js)로 쓴다. 앱은 이 파일을 import 하므로 표를 읽으려고 통신하지 않는다.
export function tableModule(table) {
  return [
    '// 만든 곳: tools/maptiles/regions.mjs(범위), region-packs.mjs(권역별 받을 크기 bytes·판 v). 손으로 고치지 않는다.',
    '// 시·도 경계를 약 1km 격자로 그려 z13 칸(약 4km)마다 권역 하나. rows는 줄마다 "글자+개수" 반복(.는 권역 없음).',
    `export default ${JSON.stringify(table)};`,
    '',
  ].join('\n');
}
