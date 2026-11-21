// 폰 없이 돌리는 자체 시험: adb 출력·uiautomator XML·웹뷰 소켓 읽기가 맞는지만 본다. node tools/phone/selftest.mjs
import assert from 'node:assert/strict';
import { parseDevices } from './adb.mjs';
import { findText, foregroundPackage, parseNodes, pickAllow, label } from './ui.mjs';
import { baseUrl, findSocket, pickPage } from './webview.mjs';

// adb devices -l
const devices = parseDevices('List of devices attached\nR3CN90ABC12          device usb:1-1 product:b0qks model:SM_S908N device:b0q transport_id:1\nemulator-5554 unauthorized\n\n');
assert.deepEqual(devices.map(d => [d.serial, d.state, d.model]), [['R3CN90ABC12', 'device', 'SM_S908N'], ['emulator-5554', 'unauthorized', '']]);
assert.deepEqual(parseDevices('List of devices attached\n* daemon started successfully\n'), []);

// 웹뷰 소켓
const unix = ['Num RefCount Protocol Flags Type St Inode Path',
  '0000: 00000002 00000000 00010000 0001 01 1 @webview_devtools_remote_1111',
  '0000: 00000002 00000000 00010000 0001 01 2 @webview_devtools_remote_23456',
  '0000: 00000002 00000000 00010000 0001 01 3 /dev/socket/zygote'].join('\n');
assert.equal(findSocket(unix, 23456), 'webview_devtools_remote_23456');
assert.equal(findSocket(unix, 99), null);
assert.equal(pickPage([{ type: 'service_worker', url: 'x' }, { type: 'page', url: 'about:blank', webSocketDebuggerUrl: 'ws://a' },
  { type: 'page', url: 'https://localhost/#/home', webSocketDebuggerUrl: 'ws://b' }]).webSocketDebuggerUrl, 'ws://b');
assert.equal(baseUrl('https://localhost/#/home'), 'https://localhost/');
assert.equal(baseUrl('http://localhost/app/?x=1#/run'), 'http://localhost/app/');

// 헬스 커넥트 허락 화면(가짜 dump)
const node = (text, cls, bounds, extra = '') => `<node index="0" text="${text}" resource-id="" class="${cls}" package="com.google.android.healthconnect.controller" content-desc="" checkable="${/checkable/.test(extra)}" checked="${/checked/.test(extra) && !/unchecked/.test(extra)}" clickable="${/Button|Switch/.test(cls)}" enabled="true" bounds="${bounds}" />`;
const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
  <node index="0" text="" class="android.widget.FrameLayout" package="com.android.systemui" content-desc="" checkable="false" checked="false" clickable="false" enabled="true" bounds="[0,0][1080,80]" />
  ${node('runee에서 헬스 커넥트 데이터에 접근하도록 허용', 'android.widget.TextView', '[40,200][1040,320]')}
  ${node('모두 허용', 'android.widget.Switch', '[800,400][1040,500]', 'checkable unchecked')}
  ${node('허용 안 함', 'android.widget.Button', '[40,1700][520,1820]')}
  ${node('허용', 'android.widget.Button', '[560,1700][1040,1820]')}
</hierarchy>`;
const nodes = parseNodes(xml);
assert.equal(nodes.length, 5);
assert.equal(foregroundPackage(nodes), 'com.google.android.healthconnect.controller');
assert.equal(label(pickAllow(nodes)), '모두 허용');                       // 켜지 않은 스위치가 먼저
const afterSwitch = nodes.map(n => (label(n) === '모두 허용' ? { ...n, checked: true } : n));
assert.equal(label(pickAllow(afterSwitch)), '허용');                      // 켠 뒤에는 허용 단추
assert.notEqual(label(pickAllow(afterSwitch)), '허용 안 함');
assert.equal(pickAllow(parseNodes(`<node text="허용 안 함" class="android.widget.Button" package="p" clickable="true" enabled="true" bounds="[0,0][10,10]" />`)), null);
assert.deepEqual(findText(nodes, /허용$/).bounds.length, 4);

console.log('폰 도구 자체 시험 통과');
