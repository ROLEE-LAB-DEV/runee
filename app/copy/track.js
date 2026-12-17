// 달리기 기록 화면 문구 (2026-11-24, 기록 방 필수 1·2·3·5)
import { josa } from './josa.js';

export function recordDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '–';
  const rounded = Math.round(sec);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor(rounded / 60) % 60;
  const seconds = rounded % 60;
  if (hours) return minutes ? `${hours}시간 ${minutes}분` : `${hours}시간`;
  if (!minutes) return `${seconds}초`;
  return seconds ? `${minutes}분 ${seconds}초` : `${minutes}분`;
}

export function fastRemovalText(timing) {
  if (!(timing.fastSec > 0)) return '';
  const km = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(timing.fastDistanceM / 1000);
  return `빠르게 이동한 구간 ${recordDuration(timing.fastSec)} · ${km}km는 뺐어요`;
}

export const track = {
  lateRouteChanged: '기록이 바뀌었어요. 받은 성장은 그대로예요.',
  phoneTitle: '이 폰으로 기록하기',
  phoneHint: '화면이 꺼져도 기록돼요. 기록 중에는 알림에 시간과 거리가 보여요.',
  phoneHintWeb: '화면을 켜 둔 동안만 기록돼요.',
  watchTitle: '워치 기록 가져오기',
  moreTitle: '더 보기',
  moreHint: '다른 앱 기록 파일(GPX·CSV) 넣기 · 견본으로 해 보기',
  fileTitle: 'GPX·CSV 파일 가져오기',
  waiting: '위치 신호를 잡는 중이에요. 하늘이 보이는 곳에서 잠시 기다려 주세요.',
  tracking: '위치를 기록하고 있어요.',
  autoPaused: '잠깐 멈췄어요 · 다시 달리면 이어져요',
  autoPauseSetting: '멈추면 시간도 멈추기',
  autoPauseHint: '서 있던 시간은 달린 시간에서 빼요. 워치에서 가져온 기록은 그대로 둬요.',
  stoppedTime: (elapsed, stopped) => `전체 ${elapsed} · 멈춘 시간 ${josa(stopped, '은/는')} 뺐어요`,
  recalculatedTime: '이 기록의 성장은 전체 시간으로 계산돼요.',
  movingTime: time => `시간 ${time}`,
  weak: '위치 신호가 잠시 약해요.',
  recoverTitle: '기록 중이던 달리기가 있어요',
  recoverBody: (time, km) => `${time} · ${km}km까지 기록돼 있어요.`,
  recoverContinue: '이어 달리기',
  recoverSave: '저장',
  recoverDiscard: '버리기',
  discardAsk: '버리면 이 기록은 사라져요.',
  discardYes: '버리기',
  discardNo: '그대로 둘게요',
  recoverSaved: '기록 중이던 달리기를 저장했어요.',
  recoverShort: '저장하기엔 달린 거리가 짧아요. 버릴까요?',
  shortAsk: (meters, seconds) => `기록이 아주 짧아요(${Math.round(meters)}m · ${recordDuration(seconds)}). 저장할까요?`,
  shortDiscard: '저장하지 않기',
  shortSave: '그래도 저장',
  shortNoGrowth: '아주 짧아서 성장에는 넣지 않았어요',
  discardFailed: '기록을 지우지 못했어요. 다시 시도해 주세요.',
  today: '오늘',
  runDate: (month, day) => `${month}월 ${day}일`,
  // 달리기 탭 제목: 오늘 달린 기록이면 "오늘의 훈련", 지난 날 기록이면 그 날짜 (2026-12-07 점검 문제 6)
  trainingToday: '오늘의 훈련',
  trainingOn: (month, day) => `${month}월 ${day}일의 훈련`,
  growthRun: (day, km, time) => `${day} ${km}km · ${time}`,
  shareRun: '인증 만들기',
  viewMap: '지도에서 자세히 보기',
  growthReady: '달린 기록을 캐릭터 성장에 더해요. 누르기 전까지는 기록만 저장돼 있어요.',
  noRoute: '이 기록에는 경로가 없어요.',
  // 배터리 안내(처음 기록할 때 한 번)
  batteryTitle: '기록이 이어지게 확인해 두세요',
  batteryBody: '폰의 배터리 절약이 러니를 멈추면 달리는 중에 기록이 멈출 수 있어요.',
  batteryHow: m => (m.includes('xiaomi') || m.includes('redmi') || m.includes('poco')
    ? '설정 > 앱 > runee > 배터리 절약을 "제한 없음"으로 해 주세요.'
    : m.includes('samsung')
      ? '설정 > 앱 > runee > 배터리를 "제한 없음"으로 해 주세요.'
      : '설정 > 앱 > runee > 배터리를 "제한 없음"으로 해 주세요.'),
  // 위치 방식 시험 스위치(2026-11-24 GPS 2차): 시험판 설정에만 보인다
  modeTitle: '위치 방식(시험용)', modeBody: '같은 코스를 두 방식으로 뛰어 비교할 때 써요. 다음 달리기부터 바뀌어요.',
  modeAuto: '자동(퓨즈드 우선)', modeGps: 'GPS만', modeNow: m => '지금: ' + (m === 'gps' ? 'GPS만' : '자동'), modeSaved: '저장했어요',
  recoverReadFail: '남은 기록을 읽지 못했어요. 다시 시도해 주세요.', recoverRetry: '다시 시도',
  batteryOpen: '설정 열기',
  batteryLater: '나중에',
};
