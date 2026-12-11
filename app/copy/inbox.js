// 선물함·기록 행사 문구 (2026-12-08, design/A16 1장·5장). 말투는 D1: "받았어요", "넣었어요". "획득", "지급 완료", "축하합니다!"는 쓰지 않는다.
// 못 채운 사람에게 실패 표시·마감 재촉("3일 남았어요!")을 하지 않는다(원칙 9-1). 상점·결제 안내를 두지 않는다.
import { josa } from './josa.js';

const md = day => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;

export const INBOX = {
  title: '선물함',
  sub: '운영자가 보내는 선물과 소식',   // 완주 선물(홈)과 헷갈리지 않게(2026-12-08 본기지 결정)
  lead: '행사 보상과 기념 선물이 여기로 와요.',
  button: '선물함',
  buttonNew: '선물함, 받을 선물이 있어요',
  pendingHead: '받을 선물',
  newsHead: '소식',
  newsDay: day => md(day),
  claimedHead: '받은 선물',
  empty: '아직 받을 선물이 없어요. 행사가 열리면 대회 탭에 보여요.',
  receive: '받기',
  receiveAll: '모두 받기',
  received: '보관함에 넣었어요.',
  receivedAll: n => `선물 ${n}개를 보관함에 넣었어요.`,
  tryOn: '입어 보기',
  inCard: '인증 카드에서 보기',
  toWardrobe: '꾸미기에서 보기',
  claimedLine: (note, at) => `${note} · ${md(at)} 받음`,
  noStats: '능력치 없음',
  blocked: '이 판에서는 받을 수 없는 선물이에요. 앱을 업데이트하면 받을 수 있어요.',
  patchAskTitle: '가슴에 달아 둘까요?',
  patchAskBody: '가슴 자리가 비어 있어요. 꾸미기에서 언제든 떼거나 바꿀 수 있어요.',
  patchAttach: '달기',
  patchLater: '나중에',
  patchAttached: '가슴에 달았어요.',
  deviceOnly: '선물은 이 폰에만 저장돼요. 앱을 지우기 전에 설정 › 백업으로 옮겨 두세요.',
  from: { event: '기록 행사', all: '모두에게 드리는 선물', tester: '비공개 시험 기념' },
};

export const EVENTS = {
  section: '기록 행사',
  lead: '조건을 채운 분은 모두 받아요. 추첨이나 순위는 없어요.',
  state: { soon: '곧 열려요', open: '진행 중', judging: '기록 확인 중', got: '받았어요', closed: '지난 행사' },
  pastHead: n => `지난 행사 ${n}개`,
  empty: '지금 열린 행사가 없어요. 열리면 여기에 보여요.',
  more: '자세히',
  close: '닫기',
  toInbox: '선물함 열기',
  /** 달리기 결과 화면의 조용한 한 줄(채운 그 달리기에만, 2026-12-11). 기한·재촉 말 없음 */
  doneInResult: note => `${josa(note, '을/를')} 채웠어요. 선물함에서 받을 수 있어요.`,
  paused: '폰 시간이 맞지 않아 행사 진행을 잠시 셀 수 없어요.',
  period: ev => `${md(ev.runFrom)} ~ ${md(ev.runTo)}`,
  soonLine: ev => `${md(ev.runFrom)}에 열려요.`,
  gotLine: '채웠어요. 선물함에 넣어 두었어요.',
  gotAllLine: '선물함에 넣어 두었어요.',
  judgingLine: ev => `기간은 끝났어요. ${md(ev.claimTo)}까지 늦게 들어온 기록도 세요.`,
  closedLine: '이번 행사는 끝났어요. 다음 행사도 여기에 보여요.',
  rewardLine: names => `받을 것 · ${names} (능력치 없음)`,
  progress: (ev, r) => {
    const n = r.now, g = r.goal;
    switch (ev.goal?.type) {
      case 'stampDays': return `달린 날 ${n} / ${g}일`;
      case 'totalKm': return `모은 거리 ${n} / ${g}km`;
      case 'shareDays': return `인증 저장 ${n} / ${g}일`;
      case 'weeks': return `${r.of}주 가운데 달린 주 ${n} / ${g}주`;
      case 'longest': return `가장 긴 한 번 ${n} / ${g}km`;
      default: return '';
    }
  },
  /** [자세히]의 규칙 전문(A16 5장 23번) */
  rules: (ev, names) => [
    `기간: ${md(ev.runFrom)}부터 ${md(ev.runTo)}까지예요. 날짜는 한국 시간으로 세요.`,
    ev.kind === 'goal' ? `조건: ${ev.text.how || ev.text.desc}` : '조건: 없어요. 기간 안에 앱을 열면 받아요.',
    ev.joinedBefore ? `대상: ${md(ev.joinedBefore)} 전에 처음 설정을 마친 분` : null,
    `받을 것: ${names}. 능력치는 없어요.`,
    '조건을 채운 분은 모두 받아요. 추첨·선착순·순위는 없어요.',
    '실제로 달려 성장에 반영한 기록만 세요. 직접 입력한 기록과 견본 기록은 세지 않아요.',
    ev.kind === 'goal' ? `${md(ev.claimTo)}까지 앱을 열면 늦게 들어온 기록도 세요.` : null,
    'SNS에 올렸는지는 세지 않아요. 돈을 내도 더 쉽게 채워지지 않아요.',
    '판정은 이 폰 안에서 해요. 달린 기록은 폰 밖으로 보내지 않아요.',
    '받은 선물은 기한 없이 선물함에 남아요. 앱을 지우면 함께 사라져요.',
  ].filter(Boolean),
};

/** "행사·소식 받기" (2026-12-08, design/A16 3-2, 사용자 결정 12-07: 처음 설정 끝에서 한 번 묻기, 미리 고르지 않음) */
export const FEED = {
  askTitle: '행사와 점검 소식을 받을까요?',
  askBody: '앱을 열 때 모두에게 같은 목록 파일을 받아요. 이때 폰의 인터넷 주소가 해외 저장소(Cloudflare)에 남을 수 있어요.',
  askKeep: '앱에 들어 있는 행사는 어느 쪽을 골라도 받아요. 설정에서 언제든 바꿀 수 있어요.',
  yes: '받기',
  no: '받지 않기',
  savedYes: '행사·소식을 받을게요.',
  savedNo: '받지 않을게요. 설정에서 바꿀 수 있어요.',
  setting: '행사·소식 받기',
  settingHint: '켜면 앱을 열 때 모두에게 같은 행사·소식 목록 파일을 받아요. 받기만 하고, 내 기록은 폰에만 있어요. 끄면 앱에 들어 있는 행사만 보여요.',
};
