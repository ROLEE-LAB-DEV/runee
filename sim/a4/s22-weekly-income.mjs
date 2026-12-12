// sim/a4/s22-weekly-income.mjs — 경제 정리 1차(2026-12-12): 주 2·4·5회 러너의 새 주간 땀방울 수입을 나눠 센다.
// 달리기 땀방울은 사실정리(research/78-경제-삼자논의-사실정리.md 1-5)의 3~10주 평균값을 그대로 쓰고,
// 선물은 실제 선물 엔진(rollGift, gift-2)과 앱의 지급 규칙(겹친 장비 자동 정리, 겉모습 24조각)을 그대로 돌린다.
// 주간 목표는 매주 채우고(30), 공식 대결은 매주 세 판 이상 한다고 본다(15). 이용자 300명 × 26주 평균.
// 돌리기: node sim/a4/s22-weekly-income.mjs
import * as engine from '../../engine/index.js';
import { deliverGift, gradesOf } from '../../app/core/gift-grant.js';
import { STARTER_IDS } from '../../app/core/catalog.js';

const PEOPLE = 300, WEEKS = 26;
const TYPES = [
  { name: '주 2회 × 30분', runs: 2, run: 34.3 },
  { name: '주 4회 × 40분', runs: 4, run: 91.0 },
  { name: '주 5회 × 50분', runs: 5, run: 109.5 },
];
const PICKS = { 1: 'shoes-2', 2: 'top-2', 3: 'acc-cap', 4: 'shoes-4', 6: 'top-4', 8: 'acc-watch' };   // 주간 목표 고르기(누적 1·2·3 데일리, 4·6·8 템포)
const memory = (init) => { const v = structuredClone(init); return { get: (k, fb = null) => v[k] ?? fb, set: (k, x) => { v[k] = structuredClone(x); return x; } }; };
const addDays = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const r1 = (n) => Math.round(n * 10) / 10;

const out = [];
for (const type of TYPES) {
  const spans = { '1~4주': [1, 4], '5~12주': [5, 12], '13~26주': [13, 26] };
  const sum = Object.fromEntries(Object.keys(spans).map((k) => [k, { giftSweat: 0, lookDupe: 0, gearDupe: 0, gearKept: 0, weeks: 0 }]));
  for (let p = 0; p < PEOPLE; p++) {
    const s = memory({ inventory: STARTER_IDS.map((id) => ({ id, paid: false })), wallet: { sweatRun: 0, sweatBattle: 0, runSweatEarned: 0 },
      character: { equipped: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' } } });
    let pity = engine.newGiftPity();
    const userId = 'sim-' + type.runs + '-' + p;
    for (let w = 1; w <= WEEKS; w++) {
      const monday = addDays('2027-01-04', (w - 1) * 7);
      const span = Object.entries(spans).find(([, [a, b]]) => w >= a && w <= b)[0];
      const row = sum[span];
      row.weeks++;
      const keys = [...Array.from({ length: Math.min(3, type.runs) }, (_, i) => ['daily', addDays(monday, i * 2)]), ['weekly', monday]];
      for (const [kind, key] of keys) {
        const gift = engine.rollGift({ userId, kind, key, grades: gradesOf(s.get('inventory')), pity });
        pity = gift.pity;
        gift.items.forEach((item, i) => {
          const got = deliverGift(s, gift, item, i, userId, new Date());
          if (item.type === 'sweat') row.giftSweat += got.added;
          else if (item.type === 'look' && got.converted) row.lookDupe += got.added;
          else if (item.type === 'gear' && got.converted) row.gearDupe += got.added;
          else if (item.type === 'gear') { row.gearKept++; row.gearDupe += got.added ?? 0; }
        });
      }
      const pick = PICKS[w];   // 주간 목표를 매주 채우면 누적 달성 수 = 주 수
      if (pick) s.set('inventory', [...s.get('inventory'), { id: pick, paid: false, source: 'weekly-goal' }]);
    }
  }
  for (const [span, row] of Object.entries(sum)) {
    const per = (n) => r1(n / row.weeks);
    const res = { type: type.name, span, run: type.run, goal: 30, battle: 15, giftSweat: per(row.giftSweat), lookDupe: per(row.lookDupe), gearDupe: per(row.gearDupe), gearKept: per(row.gearKept) };
    res.total = r1(res.run + res.goal + res.battle + res.giftSweat + res.lookDupe + res.gearDupe);
    res.runShare = Math.round(100 * (res.run + res.goal) / res.total);
    out.push(res);
    console.log(`${type.name} ${span}: 달리기 ${res.run} · 목표 ${res.goal} · 대결 ${res.battle} · 선물 땀방울 ${res.giftSweat} · 겉모습 중복 ${res.lookDupe} · 장비 중복 ${res.gearDupe} = ${res.total} (달리기+목표 ${res.runShare}%, 새로 남은 장비 주 ${res.gearKept}개)`);
  }
}
