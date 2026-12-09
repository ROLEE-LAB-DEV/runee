// 임시 캐릭터 모듈. 캐릭터 방의 app/character/index.js가 생기면 그쪽이 우선이고, 없을 때만 이 모듈이 그린다.
// 간단한 벡터 그림이라 최종 그림체가 아니다. 약속된 모양(options, render, image)을 그대로 따른다.
import { BODY_TYPES } from './labels.js';
import { ITEMS } from './catalog.js';

// 선택지의 모양은 실제 캐릭터 모듈(app/character/options.js)과 같게 맞춘다: { id, name, hex? }
const L = (id, name, extra = {}) => ({ id, name, ...extra });
export const options = {
  hair: [L('short-up', '짧은 올림머리'), L('side-part', '단정한 가르마'), L('short-curly', '짧은 곱슬'), L('ponytail', '높은 포니테일'), L('bob', '단발'), L('wavy-short', '짧은 웨이브')],
  hairColor: [L('black', '검정', { hex: '#2b2523' }), L('brown', '갈색', { hex: '#6b4430' }), L('ash', '애쉬 브라운', { hex: '#7a6a5e' }), L('gray', '희끗희끗', { hex: '#9a9590' })],
  face: [L('f1', '웃는 눈'), L('f2', '동그란 눈')],
  skin: [L('s1', '밝은 피부', { hex: '#f6d3bd' }), L('s2', '보통 피부', { hex: '#e9b896' }), L('s3', '구릿빛 피부', { hex: '#c98e68' })],
  eyewear: [L(null, '없음'), L('glasses', '안경')],
  beard: [L(null, '없음'), L('stubble', '짧은 수염')],
  bodyType: Object.entries(BODY_TYPES).map(([id, v]) => L(id, v.name, { desc: v.hint })),
};
export const defaultLook = { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null };
const HAIR_DRAW = { 'short-up': 'short-up', 'side-part': 'short-side', 'short-curly': 'curly', ponytail: 'ponytail', bob: 'bob', 'wavy-short': 'long' };

const pick = (list, id, key = 'hex') => (list.find(x => x.id === id) || list[0])[key];

// 체형 폭: 단계가 오를수록 둘 다 건강하고 탄탄한 폭(1.0 근처)으로 모인다.
function bodyWidth(bodyType, stage) {
  const s = Math.max(1, Math.min(9, stage || 1));
  const from = bodyType === 'slim' ? 0.74 : 1.34;
  return from + (1.0 - from) * ((s - 1) / 8);   // 외형 9단계(2026-12-09)
}

function hairPath(style, c) {
  const top = `<path d="M62 78 Q100 20 138 78 Q138 58 100 48 Q62 58 62 78Z" fill="${c}"/>`;
  switch (style) {
    case 'long': return `<path d="M56 86 Q58 28 100 26 Q142 28 144 86 L146 140 Q132 130 132 96 Q100 70 68 96 Q68 130 54 140Z" fill="${c}"/>`;
    case 'bob': return `<path d="M56 92 Q56 28 100 26 Q144 28 144 92 Q134 116 128 100 Q100 66 72 100 Q66 116 56 92Z" fill="${c}"/>`;
    case 'ponytail': return top + `<path d="M138 70 Q172 74 164 118 Q158 96 138 92Z" fill="${c}"/><path d="M58 84 Q60 34 100 30 Q140 34 142 84 Q100 54 58 84Z" fill="${c}"/>`;
    case 'bun': return `<circle cx="100" cy="26" r="15" fill="${c}"/><path d="M58 84 Q60 34 100 30 Q140 34 142 84 Q100 54 58 84Z" fill="${c}"/>`;
    case 'curly': return `<g fill="${c}"><circle cx="66" cy="62" r="17"/><circle cx="84" cy="44" r="18"/><circle cx="108" cy="42" r="18"/><circle cx="130" cy="58" r="17"/><circle cx="138" cy="80" r="12"/><circle cx="62" cy="82" r="12"/></g>`;
    case 'buzz': return `<path d="M62 76 Q100 40 138 76 Q100 58 62 76Z" fill="${c}" opacity=".85"/>`;
    case 'short-side': return `<path d="M58 84 Q60 32 100 28 Q142 32 142 84 Q128 58 96 56 Q74 60 58 84Z" fill="${c}"/><path d="M96 56 Q120 52 142 84 Q124 66 96 56Z" fill="${c}"/>`;
    default: return `<path d="M58 84 Q56 24 100 20 Q144 24 142 84 Q132 52 100 50 Q68 52 58 84Z" fill="${c}"/><path d="M84 30 Q100 8 118 30Z" fill="${c}"/>`;
  }
}

function svgFor(ch, pose = 'stand') {
  const look = { ...defaultLook, ...(ch?.look || {}) };
  const stage = ch?.stage || 1;
  const w = bodyWidth(ch?.bodyType, stage);
  const hair = pick(options.hairColor, look.hairColor);
  const skin = pick(options.skin, look.skin);
  const outfit = ITEMS.find(i => i.slot === 'outfit' && i.key === ch?.outfit)?.color || '#6bb7ff';
  const faceW = { f1: 36, f2: 32, f3: 40, f4: 33 }[look.face] || 36;
  const bw = 34 * w, cx = 100;
  const run = pose === 'run';
  const legL = run ? `<path d="M${cx - 8} 218 L${cx - 28} 248 L${cx - 14} 254" stroke="${skin}" stroke-width="12" fill="none" stroke-linecap="round"/>` : `<rect x="${cx - 18}" y="214" width="13" height="40" rx="6" fill="${skin}"/>`;
  const legR = run ? `<path d="M${cx + 8} 218 L${cx + 26} 236 L${cx + 38} 252" stroke="${skin}" stroke-width="12" fill="none" stroke-linecap="round"/>` : `<rect x="${cx + 5}" y="214" width="13" height="40" rx="6" fill="${skin}"/>`;
  const shoeL = run ? `<ellipse cx="${cx - 14}" cy="256" rx="14" ry="7" fill="#fff" stroke="#3b2a24" stroke-width="2"/>` : `<ellipse cx="${cx - 11}" cy="258" rx="14" ry="7" fill="#fff" stroke="#3b2a24" stroke-width="2"/>`;
  const shoeR = run ? `<ellipse cx="${cx + 42}" cy="254" rx="14" ry="7" fill="#fff" stroke="#3b2a24" stroke-width="2"/>` : `<ellipse cx="${cx + 12}" cy="258" rx="14" ry="7" fill="#fff" stroke="#3b2a24" stroke-width="2"/>`;
  const arms = run
    ? `<path d="M${cx - bw + 6} 150 L${cx - bw - 14} 176 L${cx - bw + 6} 190" stroke="${skin}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M${cx + bw - 6} 150 L${cx + bw + 16} 168 L${cx + bw + 30} 150" stroke="${skin}" stroke-width="11" fill="none" stroke-linecap="round"/>`
    : `<rect x="${cx - bw - 6}" y="146" width="12" height="52" rx="6" fill="${skin}"/><rect x="${cx + bw - 6}" y="146" width="12" height="52" rx="6" fill="${skin}"/>`;
  const eyes = `<circle cx="${cx - 13}" cy="96" r="4.2" fill="#2b1d17"/><circle cx="${cx + 13}" cy="96" r="4.2" fill="#2b1d17"/><circle cx="${cx - 12}" cy="94.6" r="1.4" fill="#fff"/><circle cx="${cx + 14}" cy="94.6" r="1.4" fill="#fff"/><path d="M${cx - 7} 111 Q${cx} 117 ${cx + 7} 111" stroke="#7b4636" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="${cx - 24}" cy="106" r="5" fill="#ff9e8a" opacity=".45"/><circle cx="${cx + 24}" cy="106" r="5" fill="#ff9e8a" opacity=".45"/>`;
  const glasses = look.eyewear === 'glasses' ? `<g fill="none" stroke="#3b2a24" stroke-width="2.4"><circle cx="${cx - 13}" cy="96" r="10"/><circle cx="${cx + 13}" cy="96" r="10"/><path d="M${cx - 3} 96 H${cx + 3}"/></g>`
    : look.eyewear === 'sport' ? `<path d="M${cx - 26} 90 H${cx + 26} V100 Q${cx + 14} 106 ${cx + 4} 100 H${cx - 4} Q${cx - 14} 106 ${cx - 26} 100Z" fill="#2b3a4a" opacity=".85"/>` : '';
  const beard = look.beard === 'full' ? `<path d="M${cx - 26} 108 Q${cx} 140 ${cx + 26} 108 Q${cx} 122 ${cx - 26} 108Z" fill="${hair}"/>` : look.beard === 'stubble' ? `<path d="M${cx - 24} 112 Q${cx} 130 ${cx + 24} 112 Q${cx} 124 ${cx - 24} 112Z" fill="${hair}" opacity=".45"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 270" role="img" aria-label="러너 캐릭터(임시 그림)">
  <ellipse cx="100" cy="262" rx="${46 * w}" ry="6" fill="#3b2a24" opacity=".12"/>
  ${legL}${legR}${shoeL}${shoeR}
  <path d="M${cx - bw} 150 Q${cx - bw - 4} 218 ${cx - bw + 10} 222 H${cx + bw - 10} Q${cx + bw + 4} 218 ${cx + bw} 150 Q${cx} 134 ${cx - bw} 150Z" fill="${outfit}"/>
  ${arms}
  <ellipse cx="${cx}" cy="96" rx="${faceW + 8}" ry="${44}" fill="${skin}"/>
  ${hairPath(HAIR_DRAW[look.hair] || 'short-up', hair)}
  ${eyes}${glasses}${beard}
</svg>`;
}

export function render(el, ch, opt = {}) {
  let data = ch, state = { pose: opt.pose || 'stand', size: opt.size || 220 };
  const box = document.createElement('div');
  el.appendChild(box);
  const draw = () => {
    box.className = 'rn-char rn-char-lite' + (state.pose === 'run' ? ' is-run' : '');
    box.style.height = state.size + 'px';
    box.style.width = Math.round(state.size * 0.74) + 'px';
    box.innerHTML = svgFor(data, state.pose);
  };
  draw();
  return {
    ready: Promise.resolve(), el: box,
    update(next, o = {}) { if (next) data = next; state = { ...state, ...o }; draw(); return Promise.resolve(); },
    destroy() { box.remove(); },
  };
}

export function image(ch, pose = 'stand') {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgFor(ch, pose));
  }).then(img => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 540;
    c.getContext('2d').drawImage(img, 0, 0, 400, 540); return c;
  });
}

export const isLite = true;
