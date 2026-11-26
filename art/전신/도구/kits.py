# -*- coding: utf-8 -*-
"""옷 한 벌 설정을 한 곳에서 (2026-11-25 공장). 모든 kit_* 도구가 kits.cfg(<키>)로 읽는다.
- 옛 옷(race·halfzip·wind·vest·hoodie)은 아래 OLD 표.
- 새 옷은 art/전신/공장/명세/<키>.json (디자인 방 꼴: key, name, neck=collar|chin_line, garment_en, folder, base_colors ...).
- 환경 변수 KIT_DIR이 있으면 폴더를 그것으로 바꾼다(모델 비교 같은 시험용).
돌려주는 칸: dir(끝 /), suf(파일 접미사 = 키), P(자료 js 접두어), delta(맨목 이음선), mode(collar|bare),
            split(None|'color'), light_top(bool), colors(옷 기준색 Lab 목록, 없으면 []), spec(명세 원본 또는 None)"""
import os, json
import numpy as np

ROOT = 'art/전신/'
SPEC_DIR = ROOT + '공장/명세/'
OLD = {
    'race': dict(dir=ROOT + '레이스/', mode='bare', delta=0.10),
    'halfzip': dict(dir=ROOT + '하프집/', mode='collar', delta=0.0),
    'wind': dict(dir=ROOT + '바람막이/', mode='collar', delta=0.0),
    'vest': dict(dir=ROOT + '베스트/', mode='collar', delta=0.0),
    'hoodie': dict(dir=ROOT + '후디/', mode='collar', delta=0.0, split='color', light_top=True),
}
OPEN_COLLAR = {'all-black'}      # 지퍼를 연 선 깃 + 안에 티: 목이 깃 사이로 드러나 'collar' 방식의 머리 지우기가 쐐기·이음선을 남겼다(kit_compose의 'open' 갈래)
NECK = {'collar': 'collar', 'chin_line': 'bare', 'bare': 'bare', '깃': 'collar', '맨목': 'bare'}


def hex_lab(h):
    h = h.lstrip('#'); rgb = np.array([[[int(h[i:i + 2], 16) for i in (0, 2, 4)]]], np.uint8)
    import cv2
    lab = cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)[0, 0]
    return [float(lab[0]), float(lab[1]), float(lab[2])]


def load_spec(key):
    p = SPEC_DIR + key + '.json'
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else None


def cfg(key):
    spec = None
    if key in OLD:
        c = dict(OLD[key])
    else:
        spec = load_spec(key)
        if spec is None: raise SystemExit(f'명세 없음: {SPEC_DIR}{key}.json')
        folder = spec.get('folder') or f'{ROOT}{spec.get("name", key).replace(" ", "")}/'
        c = dict(dir=folder if folder.endswith('/') else folder + '/', mode=NECK.get(spec.get('neck', 'collar'), 'collar'))
        c['delta'] = 0.10 if c['mode'] == 'bare' else 0.0
        if key in OPEN_COLLAR: c['mode'] = 'open'; c['delta'] = 0.10      # 열린 깃(목이 보이는 깃 옷): 턱 아래 이음선 + 깃은 목 앞(2026-11-26 올블랙 목 쐐기·이음선 고침)
        mo = spec.get('map_options', {})
        c['split'] = mo.get('split'); c['light_top'] = bool(mo.get('light_top'))
        bc = spec.get('base_colors', {})
        c['colors'] = [hex_lab(bc[k]) for k in ('top', 'bottom') if k in bc]
        c['colors_top'] = [hex_lab(bc['top'])] if 'top' in bc else []
    if os.environ.get('KIT_DIR'): c['dir'] = os.environ['KIT_DIR'].rstrip('/') + '/'
    c.setdefault('split', None); c.setdefault('light_top', False); c.setdefault('colors', []); c.setdefault('colors_top', [])
    c['suf'] = key; c['P'] = key.upper().replace('-', '_'); c['spec'] = spec
    return c
