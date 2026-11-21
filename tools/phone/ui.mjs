// uiautomator dump(XML) 읽기와 글자로 버튼 찾기. 폰 자체 화면(헬스 커넥트 허락 창 등)을 다룰 때 쓴다.
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
const unescape = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&#10;/g, ' ').replace(/&amp;/g, '&');

export function parseNodes(xml) {
  return [...String(xml).matchAll(/<node\b[^>]*>/g)].map(([tag]) => {
    const b = attr(tag, 'bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    return {
      text: unescape(attr(tag, 'text')).trim(), desc: unescape(attr(tag, 'content-desc')).trim(), id: attr(tag, 'resource-id'),
      cls: attr(tag, 'class'), pkg: attr(tag, 'package'), clickable: attr(tag, 'clickable') === 'true',
      checkable: attr(tag, 'checkable') === 'true', checked: attr(tag, 'checked') === 'true', enabled: attr(tag, 'enabled') !== 'false',
      bounds: b ? b.slice(1).map(Number) : null,
    };
  }).filter(n => n.bounds);
}

export const center = ({ bounds: [l, t, r, b] }) => [(l + r) / 2, (t + b) / 2];
export const label = n => n.text || n.desc;

/** 화면에서 가장 많이 나온 패키지 = 지금 앞에 있는 앱(시스템 상태 표시줄 제외) */
export function foregroundPackage(nodes) {
  const count = new Map();
  for (const n of nodes) if (n.pkg && !/systemui/.test(n.pkg)) count.set(n.pkg, (count.get(n.pkg) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// 누를 단추 우선순위(위일수록 먼저). "허용 안 함"·"거부"는 절대 누르지 않는다.
const NEVER = /안 ?함|거부|취소|Don.?t|Deny|Cancel|No thanks/i;
const SWITCH_ALL = /^(모두 허용|Allow all)$/i;
const ALLOW = [/^(허용|Allow)$/i, /^(앱 사용 중에만 허용|While using the app)$/i, /^(이번만 허용|Only this time)$/i, /^(계속|Continue)$/i, /^(확인|OK)$/i];

/** 눌러야 할 것(없으면 null): 아직 켜지 않은 "모두 허용" 스위치가 있으면 그것, 아니면 허용 단추 */
export function pickAllow(nodes) {
  const usable = nodes.filter(n => n.enabled && label(n) && !NEVER.test(label(n)));
  const sw = usable.find(n => SWITCH_ALL.test(label(n)) && (n.checkable || /Switch|Toggle/.test(n.cls)) && !n.checked);
  if (sw) return sw;
  for (const pattern of ALLOW) {
    const hit = usable.find(n => pattern.test(label(n)) && (n.clickable || /Button/.test(n.cls)));
    if (hit) return hit;
  }
  return null;
}

/** 글자로 찾기(부분 일치) */
export function findText(nodes, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
  return nodes.find(n => re.test(label(n)) && n.enabled) ?? null;
}

/** 조작 기록: 누르기 전 화면 캡처 + 무엇을 눌렀는지 한 줄 */
export class ActionLog {
  constructor(phone, dir) { this.phone = phone; this.dir = dir; this.n = 0; this.file = join(dir, '조작기록.md'); this.started = false; }
  async write(line) {
    await mkdir(this.dir, { recursive: true });
    if (!this.started) { this.started = true; await appendFile(this.file, '# 폰 화면 조작 기록\n\n'); }
    await appendFile(this.file, `${line}\n`);
  }
  async tap(node, why) {
    const number = String(++this.n).padStart(2, '0');
    await mkdir(this.dir, { recursive: true });
    const shot = await this.phone.screenshot(join(this.dir, `조작-${number}-누르기전.png`));
    const [x, y] = center(node);
    await this.phone.tap(x, y);
    await this.write(`- ${new Date().toLocaleTimeString('sv-SE')} · ${why} · 누름 “${label(node)}” (${Math.round(x)}, ${Math.round(y)}) · ${node.pkg}${shot ? ` · 캡처 조작-${number}-누르기전.png` : ''}`);
  }
}

/**
 * 폰 자체 화면(헬스 커넥트·권한 창)이 앞에 떠 있으면 허용 단추를 누른다. 한 번 보고 한 번만 누르고 끝낸다.
 * 반환: 눌렀으면 그 글, 아니면 null
 */
export async function allowOnce(phone, log, appPackage) {
  const nodes = parseNodes(await phone.uiDump());
  const front = foregroundPackage(nodes);
  if (!front || front === appPackage || /launcher|systemui/.test(front)) return null;
  const target = pickAllow(nodes);
  if (!target) return null;
  await log.tap(target, `앞 화면 ${front}`);
  return label(target);
}
