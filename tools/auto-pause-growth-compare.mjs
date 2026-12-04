import * as engine from '../engine/index.js';
import { rebuildFromRuns } from '../app/core/growth-profile.js';

const startedAt = '2026-01-10T18:00:00+09:00';
const now = new Date('2026-01-10T19:00:00+09:00');
const profile = { joinedAt: '2026-01-01T12:00:00+09:00' };
const movingSec = 30 * 60;
const distanceM = movingSec * 2.8;
const initial = engine.displayStats(rebuildFromRuns(engine, [], profile, now));

function statGains(run, durationSec) {
  const body = rebuildFromRuns(engine, [{ ...run, durationSec }], profile, now);
  const stats = engine.displayStats(body);
  return engine.STAT_KEYS.map(key => (stats[key] - initial[key]).toFixed(1)).join(' / ');
}

const rows = [0, 3, 6, 10].map(minutes => {
  const run = { id: `gps-compare-${minutes}`, startedAt, distanceM, source: 'gps', recordingMethod: 'active', applied: true };
  return {
    '멈춤(분)': minutes, '전체(분)': 30 + minutes, '이동(분)': 30,
    '전체 시간의 성장': statGains(run, movingSec + minutes * 60),
    '이동 시간의 성장': statGains(run, movingSec),
  };
});

console.log('시작 능력치 대비 화면 표시 증가량 (심폐력 / 지속력 / 지구력 / 스퍼트 / 각력)');
console.table(rows);
