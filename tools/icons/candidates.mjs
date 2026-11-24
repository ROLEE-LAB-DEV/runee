// runee 앱 아이콘 후보(2026-11-22 디자인 방). 안드로이드 적응형 아이콘 단위(108×108)로 그린다.
// 전경은 가운데 안전 영역(지름 66, 21~87) 안에 둔다. bg는 배경 색, fg는 전경 SVG 조각.
export const ORANGE = '#ff6a1a';
export const INK = '#0c0e11';

export const CANDIDATES = [
  {
    id: 'A', name: '길 r', note: '지금 글자 표시(r.)를 이어 가는 안. 달린 길이 r 모양으로 꺾이고 끝에 러너 점.',
    bg: '#111316',
    fg: `<path d="M40 75V55c0-9 7-16 16-16h9" fill="none" stroke="${ORANGE}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
         <circle cx="69" cy="71" r="6.5" fill="#fff"/>`,
  },
  {
    id: 'B', name: '앞으로', note: '주황 바탕에 앞으로 기운 두 줄. 속도·기록 앱 느낌이 가장 강하다.',
    bg: ORANGE,
    fg: `<path d="M30 76h12l17-44H47z" fill="${INK}"/><path d="M51 76h12l17-44H68z" fill="${INK}" opacity=".9"/>`,
  },
  {
    id: 'C', name: '트랙', note: '기울어진 육상 트랙 위의 러너 점. 대결·대회 축과도 맞는다.',
    bg: '#111316',
    fg: `<g transform="rotate(-18 54 54)">
           <ellipse cx="54" cy="54" rx="27" ry="15.5" fill="none" stroke="${ORANGE}" stroke-width="6.5"/>
           <ellipse cx="54" cy="54" rx="18" ry="8" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"/>
         </g>
         <circle cx="74.5" cy="43" r="5.5" fill="#fff"/>`,
  },
  {
    id: 'D', name: '오늘의 길', note: '밝은 바탕에 오늘 달린 길과 도착 점. 인증(미니맵) 축을 그대로 보여 준다.',
    bg: '#f3f0ea',
    fg: `<path d="M34 70c9 0 8-16 20-16s10-16 20-16" fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/>
         <circle cx="34" cy="70" r="4.5" fill="#f3f0ea" stroke="${INK}" stroke-width="3.2"/>
         <circle cx="74" cy="38" r="7" fill="${ORANGE}"/>`,
  },
];

/** 정사각 전체 아이콘(웹·iOS·안드로이드 예전 방식). round: 모서리 둥글기(0~0.5, 0이면 네모 그대로) */
export function fullSvg(c, { round = 0, size = 1024 } = {}) {
  const r = round * 108;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="${size}" height="${size}">
  <!-- runee 앱 아이콘 후보 ${c.id} "${c.name}" (tools/icons/candidates.mjs가 만든다) -->
  <rect width="108" height="108" rx="${r}" fill="${c.bg}"/>
  ${c.fg}
</svg>`;
}

/** 안드로이드 적응형 전경(투명 바탕) */
export function foregroundSvg(c, size = 432) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="${size}" height="${size}">${c.fg}</svg>`;
}

/** 런처가 원으로 잘랐을 때(둥근 아이콘): 108 중 가운데 72를 원으로 */
export function roundSvg(c, size = 192) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72" width="${size}" height="${size}">
  <defs><clipPath id="o"><circle cx="54" cy="54" r="36"/></clipPath></defs>
  <g clip-path="url(#o)"><rect x="0" y="0" width="108" height="108" fill="${c.bg}"/>${c.fg}</g></svg>`;
}

/** 런처가 둥근 네모로 잘랐을 때(예전 방식 정사각 아이콘): 가운데 72를 둥근 네모로 */
export function legacySvg(c, size = 192) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72" width="${size}" height="${size}">
  <defs><clipPath id="s"><rect x="18" y="18" width="72" height="72" rx="16"/></clipPath></defs>
  <g clip-path="url(#s)"><rect x="0" y="0" width="108" height="108" fill="${c.bg}"/>${c.fg}</g></svg>`;
}
