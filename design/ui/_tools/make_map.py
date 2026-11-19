# 시안용 '만든 동네 지도'를 SVG로 그린다 (실제 장소가 아니다).
# 밝은 판(map-day.svg)과 어두운 판(map-night.svg)을 app/assets/ui/ 에 만든다.
# 실행: python design/ui/_tools/make_map.py
import os, random, math

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'app', 'assets', 'ui')
os.makedirs(OUT, exist_ok=True)
W, H = 780, 1040  # 390x520 의 두 배

THEMES = {
    'day':   dict(land='#f6efe6', block='#ece2d6', block2='#e6dacb', park='#cdeedd', park2='#bfe7d2', water='#bfe3f5', water_edge='#a8d6ee', road='#ffffff', road_edge='#e3d6c8', big='#fff4dc', big_edge='#f0d9b0', tree='#a9dcc1'),
    'night': dict(land='#20233f', block='#282c4d', block2='#2c3155', park='#1f3a3f', park2='#234548', water='#1b3456', water_edge='#21406a', road='#373c66', road_edge='#2c3158', big='#4a4470', big_edge='#3b3760', tree='#2a5450'),
}

random.seed(7)

# 강: 왼쪽 아래에서 오른쪽 위로 휘어 흐른다
def river_path(offset=0):
    pts = []
    for i in range(0, 41):
        t = i / 40
        x = -60 + t * (W + 120)
        y = 860 - t * 520 + math.sin(t * math.pi * 1.6) * 90 + offset
        pts.append((x, y))
    return pts

def poly(points):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in points)

def build(theme):
    c = THEMES[theme]
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">']
    s.append(f'<rect width="{W}" height="{H}" fill="{c["land"]}"/>')
    # 블록: 기울어진 격자
    ang = -14
    s.append(f'<g transform="rotate({ang} {W/2} {H/2})">')
    step_x, step_y = 118, 96
    for gx in range(-3, 10):
        for gy in range(-3, 14):
            x = gx * step_x + 14
            y = gy * step_y + 12
            w = step_x - 26
            h = step_y - 24
            # 블록 안을 1~3 조각으로
            n = random.choice([1, 2, 2, 3])
            col = random.choice([c['block'], c['block'], c['block2']])
            if n == 1:
                s.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{col}"/>')
            else:
                pw = (w - (n - 1) * 8) / n
                for k in range(n):
                    s.append(f'<rect x="{x + k * (pw + 8):.1f}" y="{y}" width="{pw:.1f}" height="{h}" rx="8" fill="{col}"/>')
    # 공원 두 곳
    s.append(f'<rect x="250" y="120" width="210" height="160" rx="26" fill="{c["park"]}"/>')
    s.append(f'<rect x="520" y="620" width="170" height="150" rx="26" fill="{c["park"]}"/>')
    for _ in range(26):
        tx = random.uniform(262, 448); ty = random.uniform(132, 268)
        s.append(f'<circle cx="{tx:.0f}" cy="{ty:.0f}" r="{random.uniform(6,11):.0f}" fill="{c["tree"]}"/>')
    # 길 (가로·세로)
    for gx in range(-3, 10):
        x = gx * step_x + 1
        s.append(f'<rect x="{x}" y="-400" width="12" height="2000" fill="{c["road"]}"/>')
    for gy in range(-3, 14):
        y = gy * step_y
        s.append(f'<rect x="-400" y="{y}" width="2000" height="10" fill="{c["road"]}"/>')
    # 큰길 두 개
    s.append(f'<rect x="-400" y="{4*step_y-6}" width="2000" height="22" fill="{c["big"]}" stroke="{c["big_edge"]}" stroke-width="2"/>')
    s.append(f'<rect x="{3*step_x-6}" y="-400" width="22" height="2000" fill="{c["big"]}" stroke="{c["big_edge"]}" stroke-width="2"/>')
    s.append('</g>')
    # 강변 공원 띠 + 강
    rp = river_path()
    top = [(x, y - 70) for x, y in rp]
    bot = [(x, y + 70) for x, y in rp]
    s.append(f'<polygon points="{poly(top + bot[::-1])}" fill="{c["park2"]}"/>')
    top = [(x, y - 40) for x, y in rp]
    bot = [(x, y + 40) for x, y in rp]
    s.append(f'<polygon points="{poly(top + bot[::-1])}" fill="{c["water"]}" stroke="{c["water_edge"]}" stroke-width="3"/>')
    # 다리
    for t in (0.28, 0.7):
        i = int(t * 40)
        x, y = rp[i]
        s.append(f'<rect x="{x-9:.0f}" y="{y-70:.0f}" width="18" height="140" rx="4" fill="{c["big"]}" stroke="{c["big_edge"]}" stroke-width="2" transform="rotate(-38 {x:.0f} {y:.0f})"/>')
    s.append('</svg>')
    return '\n'.join(s)

for t in THEMES:
    with open(os.path.join(OUT, f'map-{t}.svg'), 'w', encoding='utf-8') as fp:
        fp.write(build(t))

# 시안용 경로 (강 북쪽 둑을 따라 갔다가 돌아오는 길, 390x520 좌표)
rp = river_path(-58)
route = [(x / 2, y / 2) for x, y in rp[6:34]]
d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in route)
with open(os.path.join(ROOT, 'design', 'ui', '_tools', 'route.txt'), 'w', encoding='utf-8') as fp:
    fp.write(d + '\n')
print('ok', len(route))
