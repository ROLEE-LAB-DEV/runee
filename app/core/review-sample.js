// 심사자용 견본 (2026-11-24, 사업/출시-앱점검표.md 6장 11번). 플레이 심사자가 달리지 않고도 성장·인증·대결·친선전을 볼 수 있게 한다.
//   견본 러너 코드: 앱 액세스 칸에 그대로 적는다. 대회 > 친구 러너 친선전에서 붙여 넣으면 "견본러너"가 상대로 추가된다.
//   (이 코드는 만든 주가 고정이라 "몇 주 전에 만든 코드" 표시가 뜨는 것이 정상이다.)
import { parseCode } from './runner-code.js';
import { add } from './friends.js';

export const SAMPLE_FRIEND_CODE = 'RC1-eyJ2IjoxLCJrIjoiZCIsIm4iOiLqsqzrs7jrn6zrhIgiLCJwIjoic2xpbS1idXp6IiwiaCI6ImJsYWNrIiwiZSI6MCwibyI6ImJhc2ljIiwiYiI6InNsaW0iLCJnIjozLCJ3IjoiMjAyNi1XNDgiLCJzIjpbMTgsMTksMTcsMTYsMTVdLCJyIjpbMC40LDAuNCwwLDAsMF19-17bdl1';

/** 견본 친구 러너를 목록에 넣는다(이미 있으면 그대로). → 'added' | 'exists' | 'full' */
export function addSampleFriend(store, now = new Date()) {
  const parsed = parseCode(SAMPLE_FRIEND_CODE);
  if (!parsed.ok) return 'full';
  const result = add(store, parsed.data, { sum: parsed.sum, now });
  return result.ok ? 'added' : result.reason === 'dup' ? 'exists' : 'full';
}
