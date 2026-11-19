# runee 아이콘 만들기: app/design/icons/*.svg 와 app/design/icons.css 를 만든다
# 24x24, 선 굵기 2, 둥근 끝. 색은 CSS 마스크로 글자색을 따른다.
# 실행: python design/ui/_tools/make_icons.py  (프로젝트 폴더 맨 위에서)
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'app', 'design', 'icons')
os.makedirs(OUT, exist_ok=True)
S = 'fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
F = 'fill="#000"'
W = 'fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'

I = {
    # 탭
    'home': f'<path {S} d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5h-6v5.5H5.5A1.5 1.5 0 0 1 4 19z"/>',
    'home-fill': f'<path {F} d="M3.4 9.7 11.4 3.2a1 1 0 0 1 1.2 0l8 6.5c.25.2.4.5.4.8V19a2.5 2.5 0 0 1-2.5 2.5H15a1 1 0 0 1-1-1v-4.5h-4v4.5a1 1 0 0 1-1 1H5.5A2.5 2.5 0 0 1 3 19v-8.5c0-.3.15-.6.4-.8z"/>',
    'run': f'<circle {S} cx="14.5" cy="4.5" r="2"/><path {S} d="m6 20 3.5-5 3 2 1-5.5L10 13l-2.5-2.5L11 8l4 1 2.5 3.5H20M13.5 11.5l1.5 4-2 4.5"/>',
    'trophy': f'<path {S} d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v3.5M8.5 20h7M9.5 20l.5-3.5h4l.5 3.5"/>',
    'shirt': f'<path {S} d="M9 3.5c.5 1.6 1.6 2.5 3 2.5s2.5-.9 3-2.5l5 2.3-1.8 4.2-2.2-.8V20.5H8V9.2L5.8 10 4 5.8z"/>',
    'user': f'<circle {S} cx="12" cy="8" r="4"/><path {S} d="M4.5 20.5c1-3.8 4-5.8 7.5-5.8s6.5 2 7.5 5.8"/>',
    'records': f'<path {S} d="M5 20V12M10 20V5M15 20v-9M20 20V8"/>',
    # 이동·동작
    'back': f'<path {S} d="M15 5 8 12l7 7"/>',
    'chevron': f'<path {S} d="m9 5 7 7-7 7"/>',
    'chevron-down': f'<path {S} d="m5 9 7 7 7-7"/>',
    'close': f'<path {S} d="M6 6l12 12M18 6 6 18"/>',
    'plus': f'<path {S} d="M12 5v14M5 12h14"/>',
    'check': f'<path {S} d="m4.5 12.5 5 5L19.5 7"/>',
    'more': f'<circle {F} cx="5" cy="12" r="1.8"/><circle {F} cx="12" cy="12" r="1.8"/><circle {F} cx="19" cy="12" r="1.8"/>',
    'settings': f'<circle {S} cx="12" cy="12" r="3"/><path {S} d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
    'bell': f'<path {S} d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
    'share': f'<path {S} d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12v6.5A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2V12"/>',
    'download': f'<path {S} d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
    'play': f'<path {F} d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/>',
    'pause': f'<rect {F} x="6.5" y="5" width="4" height="14" rx="1.2"/><rect {F} x="13.5" y="5" width="4" height="14" rx="1.2"/>',
    'replay': f'<path {S} d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/>',
    'edit': f'<path {S} d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    'info': f'<circle {S} cx="12" cy="12" r="9"/><path {S} d="M12 11v5.5"/><circle {F} cx="12" cy="7.8" r="1.3"/>',
    'lock': f'<rect {S} x="5" y="10.5" width="14" height="10" rx="2.5"/><path {S} d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    'eye-off': f'<path {S} d="M3.5 12S7 6 12 6c1.4 0 2.6.4 3.7 1M20.5 12S17 18 12 18c-1.4 0-2.6-.4-3.7-1M4 4l16 16M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    'camera': f'<path {S} d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3L9.5 4.5h5L16.2 7h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle {S} cx="12" cy="13" r="3.3"/>',
    'image': f'<rect {S} x="3.5" y="4.5" width="17" height="15" rx="3"/><circle {S} cx="9" cy="10" r="1.8"/><path {S} d="m4 17.5 5-4.5 3.5 3 3-2.5 4.5 4"/>',
    'video': f'<rect {S} x="3" y="6" width="13" height="12" rx="3"/><path {S} d="m16 10.5 5-3v9l-5-3z"/>',
    'gif': f'<rect {S} x="3" y="5" width="18" height="14" rx="3"/><path {S} d="M10 10H8.2a1.2 1.2 0 0 0-1.2 1.2v1.6A1.2 1.2 0 0 0 8.2 14H10v-2H9M13 10v4M16 14v-4h2.2M16 12h1.8"/>',
    'calendar': f'<rect {S} x="4" y="5.5" width="16" height="15" rx="3"/><path {S} d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    'clock': f'<circle {S} cx="12" cy="12" r="8.5"/><path {S} d="M12 7.5V12l3 2"/>',
    'map': f'<path {S} d="m3.5 6.5 5.5-2.5 6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5zM9 4v13.5M15 6.5V20"/>',
    'route': f'<circle {S} cx="6" cy="18" r="2.2"/><circle {S} cx="18" cy="6" r="2.2"/><path {S} d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
    'pin': f'<path {S} d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle {S} cx="12" cy="10" r="2.4"/>',
    'flag': f'<path {S} d="M5.5 21V4M5.5 4.5c4-2 6.5 2 11 0v8.5c-4.5 2-7-2-11 0"/>',
    'pace': f'<path {S} d="M4 16a8 8 0 1 1 16 0"/><path {S} d="m12 16 4-5"/><circle {F} cx="12" cy="16" r="1.6"/>',
    'distance': f'<path {S} d="M4 19 9.5 5 14 15l2.5-5L20 19"/>',
    'fire': f'<path {S} d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.5-5.4 3.5-8.3.9 1.6 1.7 2.4 2.7 2.8C11.6 6.6 13 4.2 15 3c-.2 2.6 3.5 5.6 3.5 11.8 0 3.6-2.6 6.2-6.5 6.2z"/>',
    'sparkle': f'<path {F} d="M12 2.5c.5 4.4 2.6 6.6 7 7.1v.8c-4.4.5-6.5 2.7-7 7.1h-.8c-.5-4.4-2.7-6.6-7.1-7.1v-.8c4.4-.5 6.6-2.7 7.1-7.1z"/><path {F} d="M19 15.5c.2 1.8 1 2.6 2.8 2.8v.4c-1.8.2-2.6 1-2.8 2.8h-.4c-.2-1.8-1-2.6-2.8-2.8v-.4c1.8-.2 2.6-1 2.8-2.8z"/>',
    'gift': f'<rect {S} x="3.5" y="8.5" width="17" height="4" rx="1.2"/><path {S} d="M5 12.5v6.5A1.5 1.5 0 0 0 6.5 20.5h11A1.5 1.5 0 0 0 19 19v-6.5M12 8.5v12M12 8.5C10.5 5 7 4.5 7 6.5S10 8.5 12 8.5zM12 8.5C13.5 5 17 4.5 17 6.5s-3 2-5 2z"/>',
    'bag': f'<path {S} d="M5 8h14l-1 12.5H6zM9 8V6.5a3 3 0 0 1 6 0V8"/>',
    'hammer': f'<path {S} d="m13 6.5 4.5 4.5M10.5 9 15 4.5l4.5 4.5L15 13.5zM12.7 11.3 4.5 19.5"/>',
    'swords': f'<path {S} d="M4 4h4l9 9M20 4h-4l-9 9M14.5 15.5l2-2 3.5 3.5-2 2zM9.5 15.5l-2-2L4 17l2 2zM18 18l2 2M6 18l-2 2"/>',
    'users': f'<circle {S} cx="9" cy="8.5" r="3.5"/><path {S} d="M2.5 20c.8-3.4 3.4-5.3 6.5-5.3s5.7 1.9 6.5 5.3M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.9c1.8.7 3 2.4 3.5 5.1"/>',
    'shield': f'<path {S} d="M12 3 5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6z"/>',
    'star': f'<path {F} d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8z"/>',
    # 능력치
    'stat-cardio': f'<path {F} d="M12 20.5s-8.5-5-8.5-11A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.9c0 6-8.5 11-8.5 11z"/>',
    'stat-tempo': f'<path {S} d="M3 10c2.2-4 4.3-4 6.5 0s4.3 4 6.5 0 3.5-3 5-2"/><path {S} d="M3 16.5c2.2-2.4 4.3-2.4 6.5 0s4.3 2.4 6.5 0 3.5-1.8 5-1.2"/>',
    'stat-endurance': f'<path {F} d="M2.5 19.5 9 8.5l3.2 5 2.3-3.4 7 9.4z"/><circle {F} cx="17.5" cy="5.5" r="2"/>',
    'stat-sprint': f'<path {F} d="M13.5 2.5 4.5 13.5h6.2l-1.2 8 9-11h-6.2z"/>',
    'stat-legs': f'<path {F} d="M8 3.5c2.6 0 4.2 1.8 4.2 4.6 0 1.6-.5 2.7-.5 4 0 1.5 1 2.3 3 2.9 2.6.8 5.3 1.4 5.3 3.7 0 1.4-1.2 2.3-3 2.3H6.5c-2 0-3-1-3-3.2 0-2.2 1.3-3.7 1.3-6.5S3.8 3.5 8 3.5z"/>',
    'stat-condition': f'<circle {F} cx="12" cy="12" r="4.5"/><path {S} d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    # 재화·아이템 칸
    'sweat': f'<path {F} d="M12 2.8c3.4 4.6 6.2 8.2 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-3.4 2.8-7 6.2-11.6z"/>',
    'material': f'<path {F} d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/>',
    'shoe': f'<path {S} d="M3 16.5V8.5c0-.6.5-1 1-.9l3.2.7c.8 2 2.2 2.7 4 2.4l1.2-.8c2.6 2.5 5.2 2.6 7.6 3.4.8.3 1 1 1 1.7v1.5zM3 16.5v2h18v-2M11 11.5l-1.4-2.1M13.5 12.5l1.3-1.9"/>',
    'cap': f'<path {S} d="M3.5 15c0-5.2 3.7-8.5 8.5-8.5s7.5 3 7.5 6.2v2.3zM19.5 15H22M12 6.5v-1"/>',
    'watch': f'<rect {S} x="6.5" y="7" width="11" height="10" rx="3"/><path {S} d="M8.5 7 9.2 3h5.6l.7 4M8.5 17l.7 4h5.6l.7-4M12 10v2.2l1.5 1"/>',
    'medal': f'<path {S} d="m8 3 3 6M16 3l-3 6"/><circle {S} cx="12" cy="14.5" r="5.5"/>',
    'tattoo': f'<path {S} d="M12 20.5c-4-3-7-5.6-7-9.3a3.7 3.7 0 0 1 7-1.6 3.7 3.7 0 0 1 7 1.6c0 3.7-3 6.3-7 9.3z"/><path {S} d="M12 9.6V17M9.5 13.5h5"/>',
    'charm': f'<circle {S} cx="12" cy="5.5" r="2"/><path {S} d="M12 7.5v2M12 9.5l5 4.5-5 6.5-5-6.5z"/>',
    'pet': f'<circle {F} cx="6" cy="10.5" r="2"/><circle {F} cx="9.6" cy="6.5" r="2"/><circle {F} cx="14.4" cy="6.5" r="2"/><circle {F} cx="18" cy="10.5" r="2"/><path {F} d="M12 11.5c2.8 0 5.5 3.4 5.5 6 0 1.8-1.3 2.8-3 2.8-1 0-1.6-.5-2.5-.5s-1.5.5-2.5.5c-1.7 0-3-1-3-2.8 0-2.6 2.7-6 5.5-6z"/>',
    'body': f'<circle {S} cx="12" cy="5" r="2.3"/><path {S} d="M7 9.5h10M12 9.5v5.5M12 15l-3 6M12 15l3 6"/>',
}

css = ['/* runee 아이콘 — 디자인 방. design/ui/_tools/make_icons.py 가 만든다. 고치려면 그 파일을 고친다.',
       '   쓰는 법: <i class="rn-icon rn-i-home" aria-hidden="true"></i>  (components.css 의 .rn-icon 과 함께)',
       '   그림 파일로 쓸 때: <img src="design/icons/home.svg"> (검은색) */']
for name, body in I.items():
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">{body}</svg>\n'
    with open(os.path.join(OUT, name + '.svg'), 'w', encoding='utf-8') as fp:
        fp.write(svg)
    css.append(f'.rn-i-{name} {{ --rn-icon: url("icons/{name}.svg"); }}')
with open(os.path.join(ROOT, 'app', 'design', 'icons.css'), 'w', encoding='utf-8') as fp:
    fp.write('\n'.join(css) + '\n')
print(len(I), 'icons')
