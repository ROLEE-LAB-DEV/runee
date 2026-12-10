// 2026-12-10 정식 판 다듬기 2: 정식 판(TESTER_EDITION=false)에서 상점 "나오면 알려 드려요" 칸의 원화 값을 숨긴다.
// 화면 없이 확인할 수 있는 것: 소스에 값을 판 가르기 없이 바로 쓰는 곳이 없는지, 앱 안 원화 문구가 정해진 곳에만 있는지.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { WISH } from '../../copy/tester.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

test('상점 수요 신청 칸은 값(item.price)을 시험판일 때만 글에 넣는다', () => {
  const shop = read('screens/shop.js');
  // item.price는 TESTER_EDITION을 따지는 도우미 두 곳에서만 쓴다
  const uses = shop.split('\n').filter(line => /item\.price/.test(line));
  assert.equal(uses.length, 2, '값을 쓰는 줄은 도우미 두 줄뿐이어야 한다');
  for (const line of uses) assert.match(line, /TESTER_EDITION/, line.trim());
  // 이름·"나오면 알려 줘" 단추·안내 문구는 정식 판에도 그대로 있다
  assert.match(shop, /item\.name/);
  assert.match(shop, /WISH\.ask/);
  assert.ok(WISH.items['coordi-set'].price && WISH.items['comfort-pass'].price, '시험판용 값은 그대로 둔다');
});

test('앱 안에서 원화 숫자를 글로 쓰는 곳은 정해진 두 파일뿐이다', () => {
  const found = [];
  const walk = dir => {
    for (const name of readdirSync(join(root, dir))) {
      if (['test', 'node_modules', 'assets', 'mapdata', 'tools'].includes(name)) continue;
      const path = join(dir, name);
      if (statSync(join(root, path)).isDirectory()) walk(path);
      else if (name.endsWith('.js') && /\d[\d,]*원/.test(read(path).split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n'))) found.push(path.replaceAll('\\', '/'));
    }
  };
  walk('.');
  // copy/tester.js(수요 신청 값, 시험판에서만 보임) · core/catalog.js(결제를 열 때 쓸 가격표, 지금은 화면에 안 나옴) 말고는 없어야 한다
  assert.deepEqual(found.filter(path => !['copy/tester.js', 'core/catalog.js'].includes(path)), [], '새 원화 문구는 판 가르기를 거쳐야 한다');
});
