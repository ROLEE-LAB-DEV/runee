// 시안 전용: 만든 경로를 지도 위에 그린다. 실제 앱은 오늘의 훈련 방의 모듈을 쓴다.
// 좌표는 390x520 지도 기준 (app/assets/ui/map-*.svg 와 같은 비율)
const OUT = [[37.5,392.8],[60,387],[82.5,378.8],[105,367.9],[127.5,354.2],[150,337.7],[172.5,318.7],[195,297.5],[217.5,274.6],[240,250.6],[262.5,226.4],[285,202.4],[307.5,179.5],[330,158.3],[341.2,148.5]];
// 돌아오는 길: 한 블록 안쪽 길로
const BACK = [[352,140],[356,128],[338,118],[318,128],[296,146],[272,166],[252,186],[236,206],[214,228],[190,250],[168,272],[146,292],[124,310],[100,326],[78,338],[58,350],[44,362],[36,378],[37.5,392.8]];
export const ROUTE = OUT.concat(BACK);

function smooth(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    d += ` Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]} ${last[1]}`;
}

// svg: <svg viewBox="0 0 390 520">, opts: { hideEnds, night, progress(0~1), width }
// hideEnds: 출발·도착 근처(앞뒤 TRIM 만큼)를 아예 그리지 않는다. 가린 자리를 원으로 표시하면
//           오히려 집 위치를 짚어 주므로 표시하지 않고, "출발·도착 가림" 안내는 지도 밖에 둔다.
export const TRIM = 0.1;
export function drawRoute(svg, opts = {}) {
  const { hideEnds = true, night = false, progress = 1, width = 7 } = opts;
  const d = smooth(ROUTE);
  const id = 'g' + Math.random().toString(36).slice(2, 7);
  const a = hideEnds ? TRIM : 0;
  const b = hideEnds ? 1 - TRIM : 1;
  const len = Math.max(0, Math.min(b, a + (b - a) * progress) - a);
  const dash = `pathLength="1" stroke-dasharray="${len} 2" stroke-dashoffset="${-a}"`;
  svg.insertAdjacentHTML('beforeend', `
    <defs>
      <linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#ff9a3c"/><stop offset=".55" stop-color="#ff5a3c"/><stop offset="1" stop-color="#ff3f7a"/>
      </linearGradient>
      <filter id="${id}b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
    </defs>
    <path d="${d}" ${dash} fill="none" stroke="${night ? '#ff6b3d' : '#ff8a5c'}" stroke-opacity="${night ? .55 : .35}" stroke-width="${width + 10}" stroke-linecap="round" stroke-linejoin="round" filter="url(#${id}b)"/>
    <path d="${d}" ${dash} fill="none" stroke="#fff" stroke-width="${width + 4}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${night ? .25 : 1}"/>
    <path d="${d}" ${dash} fill="none" stroke="url(#${id})" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>
    <path class="route-line" d="${d}" fill="none" stroke="none"/>
  `);
  return svg.querySelector('.route-line');
}

// 경로 위의 한 점 (0~1)
export function pointAt(svg, t) {
  const p = svg.querySelector('.route-line');
  const len = p.getTotalLength();
  const pt = p.getPointAtLength(len * t);
  return { x: pt.x, y: pt.y };
}
