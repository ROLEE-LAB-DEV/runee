import { seededRandom } from './rng.js';

// Each line starts with the entrant name. Optional fields narrow when it can be used.
export const COMMENTARY = {
  pass: [
    { text: '선수가 {n}명을 제쳤어요.' },
    { text: '선수가 {n}명을 앞서며 순위를 올렸어요.' },
    { phase: 'early', text: '선수가 초반에 {n}명을 앞질렀어요.' },
    { phase: 'middle', text: '선수가 중반에 {n}명을 제치고 앞으로 나왔어요.' },
    { phase: 'final', text: '선수가 막판에 {n}명을 추월했어요.' },
    { kind: 'hill', text: '선수가 언덕 코스에서 {n}명을 제쳤어요.' },
  ],
  lead: [
    { text: '선수가 선두에 올랐어요.' },
    { text: '선수가 맨 앞자리를 가져갔어요.' },
    { phase: 'early', strategy: 'front', text: '선수가 초반부터 앞에서 끄는 작전으로 선두를 잡았어요.' },
    { phase: 'middle', text: '선수가 중반에 선두 자리를 넘겨받았어요.' },
    { phase: 'final', strategy: 'closer', text: '선수가 막판에 치고 나가 선두에 섰어요.' },
    { kind: 'flat', text: '선수가 평지 코스의 새 선두예요.' },
  ],
  kick: [
    { text: '선수에게 막판에 속도를 올릴 때가 왔어요.' },
    { strategy: 'front', text: '선수가 앞에서 끌기 작전의 마지막 구간에 들어섰어요.' },
    { strategy: 'even', text: '선수가 내 페이스 작전에서 남은 힘을 쓸 때예요.' },
    { strategy: 'closer', text: '선수가 막판 스퍼트 작전에 들어갔어요.' },
    { kind: 'flat', text: '선수가 평지 코스에서 마지막 승부에 들어갔어요.' },
    { kind: 'finalHill', text: '선수가 막판 언덕 코스에서 가속을 시작할 때예요.' },
  ],
  blocked: [
    { text: '선수가 앞선 선수들 사이에서 속도를 내기 어려웠어요.' },
    { text: '선수 앞에 다른 선수들이 모여 있어요. 속도를 올리기 어려운 자리예요.' },
    { phase: 'final', text: '선수가 막판에 앞선 선수들과 가까워 속도를 내기 어려워요.' },
    { strategy: 'closer', text: '선수가 앞선 선수들 사이에서 스퍼트를 살리기 어려웠어요.' },
    { kind: 'flat', text: '선수가 평지 코스에서 앞선 선수들에 막혔어요.' },
    { kind: 'finalHill', text: '선수가 막판 언덕 코스에서 앞선 선수들에 막혔어요.' },
  ],
  tired: [
    { text: '선수가 남은 힘을 다 써 속도를 줄였어요.' },
    { text: '선수가 힘을 다 썼어요. 조금 느린 속도로 이어가요.' },
    { phase: 'early', text: '선수가 초반에 힘을 다 써 속도를 낮췄어요.' },
    { phase: 'middle', text: '선수가 중반에 남은 힘을 다 써 속도를 줄였어요.' },
    { phase: 'final', text: '선수가 막판에 힘을 다 써 속도가 줄었어요.' },
    { kind: 'finalHill', text: '선수가 막판 언덕 코스에서 힘을 다 써 속도를 낮췄어요.' },
  ],
  finish: [
    { text: '선수가 결승선을 통과했어요.' },
    { text: '선수의 기록이 결승선에서 확정됐어요.' },
    { kind: 'flat', text: '선수가 평지 코스의 결승선에 닿았어요.' },
    { kind: 'hill', text: '선수가 언덕 코스를 지나 결승선을 통과했어요.' },
    { kind: 'finalHill', text: '선수가 마지막 오르막을 지나 결승선에 닿았어요.' },
    { strategy: 'even', text: '선수가 내 페이스 작전으로 결승선까지 왔어요.' },
  ],
};

export function commentaryFor({ event, entrant, course, progress, seed, sequence }) {
  const phase = progress < 0.3 ? 'early' : progress < 0.8 ? 'middle' : 'final';
  const lines = COMMENTARY[event.type].filter((line) =>
    (!line.phase || line.phase === phase) &&
    (!line.kind || line.kind === course.kind) &&
    (!line.strategy || line.strategy === entrant.strategy));
  const random = seededRandom(seed + '|commentary|' + sequence);
  const line = lines[Math.floor(random() * lines.length)];
  return entrant.name + ' ' + line.text.replace('{n}', String(event.n));
}
