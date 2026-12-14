// sim/a4/s24-low-cell.mjs — 대결·보상 뒷정리(2026-12-14): 가장 낮은 칸(칸 2 "위 보통 몸")에서 무료 선물 운 차이가 큰 까닭을 잰다.
//   s21-gear-luck.mjs와 같은 판짜기(최악=안 맞는 종류 일반, 최상=맞는 종류 특선). 몸을 칸에 맞추는 방법만 고를 수 있다.
//   shift: s21처럼 다섯 능력치에 같은 값을 더하고 뺀다(낮은 칸에서 보통 몸의 스퍼트가 4점대로 눌린다)
//   scale: 비율을 지킨 채 줄인다(실제로 달려 쌓은 몸에 가깝다)
// 돌리기: node sim/a4/s24-low-cell.mjs [shift|scale] [판 수] [칸들, 예: 2,10,22,30]
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, GIFT } from '../../engine/index.js';
import { raceOrder, LUCK } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';
const r2 = n => Math.round(n*100)/100;
const mode = process.argv[2] ?? 'shift'; const N = Number(process.argv[3] ?? 2000);
const Q = GIFT.qualityBonus;
const SHAPES = { '보통 몸': { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 }, '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 }, '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 }, '고른 몸': { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 } };
function tuned(shape, target) { let lo=-60,hi=60,best; for(let i=0;i<30;i++){const s=(lo+hi)/2; best=Object.fromEntries(STAT_KEYS.map(k=>[k,Math.min(100,Math.max(1,Math.round((mode==='scale'? shape[k]*(1+s/60): shape[k]+s)*10)/10))])); if(power(best)<target) lo=s; else hi=s;} return best; }
const filler = (cell, used) => { let rest=Math.max(0,typicalGear(cell)-used); const out=[]; for (const [slot,stat] of [['medal','cardio'],['tattoo','endurance'],['charm','tempo'],['pet','legs']]) { if (rest<=1e-9) break; const p=r2(Math.min(0.2,rest)); out.push({slot,bonus:{[stat]:p}}); rest-=p;} return out; };
const gearOf=(shoe,top,q)=>[{slot:'shoes',bonus:{[shoe]:r2(0.4+(Q.shoes[q]??0))}},{slot:'top',bonus:{[top]:r2(0.3+(Q.top[q]??0))}},{slot:'accessory',bonus:{cardio:r2(0.2+(Q.accessory[q]??0))}}];
const me=(stats,gear)=>({id:'me',name:'나',stats,gear,strategy:'even',isMe:true});
const rankOf=(stats,gear,cell,seed)=>raceOrder({entrants:[me(stats,gear),...pickLineup({cell,seed})],course:COURSES[seed%3].id,seed,luck:LUCK.league}).indexOf(0)+1;
const cells = (process.argv[4] ?? '2,10').split(',').map(Number);
const gaps=[];
for (const cell of cells) for (const [spot,at] of Object.entries({'아래':0.2,'가운데':0.5,'위':0.8})) for (const [name,shape] of Object.entries(SHAPES)) {
  const stats=tuned(shape, cellLow(cell)+cellWidth(cell)*at); const fill=filler(cell,0.9);
  const types=[]; for (const shoe of ['tempo','sprint']) for (const top of ['endurance','tempo']) types.push({shoe,top});
  const M=Math.max(300,Math.round(N/10));
  for (const t of types){t.win=0; for(let s=1;s<=M;s++) if(rankOf(stats,[...gearOf(t.shoe,t.top,'plain'),...fill],cell,s+900000)===1) t.win++;}
  types.sort((a,b)=>b.win-a.win); const g=types[0], b=types.at(-1);
  const w={worst:0,plain:0,best:0};
  for(let s=1;s<=N;s++){ if(rankOf(stats,[...gearOf(b.shoe,b.top,'plain'),...fill],cell,s)===1)w.worst++; if(rankOf(stats,[...gearOf(g.shoe,g.top,'plain'),...fill],cell,s)===1)w.plain++; if(rankOf(stats,[...gearOf(g.shoe,g.top,'select'),...fill],cell,s)===1)w.best++; }
  const p=n=>r2(100*n/N); gaps.push(p(w.best-w.worst));
  console.log(cell,spot,name,'sprint',stats.sprint,'win',p(w.worst),p(w.plain),p(w.best),'gap',p(w.best-w.worst), 'good',g.shoe,g.top,'bad',b.shoe,b.top);
}
console.log('mean gap', r2(gaps.reduce((a,b)=>a+b,0)/gaps.length), 'max', Math.max(...gaps));
