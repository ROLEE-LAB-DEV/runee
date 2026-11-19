#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""견본 경로 세 개를 직접 만든다(누군가의 실제 기록이 아님).

공개된 장소(여의도 한강공원, 올림픽공원, 청계천·종로) 위에 손으로 찍은 기준점을
부드러운 곡선으로 잇고, 달리는 속도 변화와 작은 위치 흔들림을 흉내 내서
2초 간격의 GPX(일부는 CSV)로 저장한다.

    python tools/minimap/make_routes.py
"""
import math, random
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "견본" / "경로"
R = 6371008.8


def to_xy(lat, lon, lat0, lon0):
    return (math.radians(lon - lon0) * R * math.cos(math.radians(lat0)), math.radians(lat - lat0) * R)


def to_ll(x, y, lat0, lon0):
    return (lat0 + math.degrees(y / R), lon0 + math.degrees(x / (R * math.cos(math.radians(lat0)))))


def catmull(pts, closed=False, step=1.0):
    """기준점들을 지나는 부드러운 곡선을 약 step 미터 간격 점으로."""
    P = list(pts)
    if closed:
        P = [P[-1]] + P + [P[0], P[1]]
    else:
        P = [P[0]] + P + [P[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        seg = math.dist(p1, p2)
        n = max(2, int(seg / step))
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                                    + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(P[-2] if not closed else out[0])
    return out


def length(path):
    return sum(math.dist(path[i], path[i + 1]) for i in range(len(path) - 1))


def cut(path, dist):
    """앞에서부터 dist 미터까지만."""
    acc, out = 0.0, [path[0]]
    for i in range(len(path) - 1):
        d = math.dist(path[i], path[i + 1])
        if acc + d >= dist:
            t = (dist - acc) / d
            out.append((path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t))
            return out
        acc += d
        out.append(path[i + 1])
    return out


def offset(path, off):
    """진행 방향 오른쪽으로 off 미터 옮긴 길(돌아오는 길이 갈 때 길과 살짝 떨어지게)."""
    out = []
    for i, p in enumerate(path):
        a, b = path[max(0, i - 3)], path[min(len(path) - 1, i + 3)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = math.hypot(dx, dy) or 1
        out.append((p[0] + dy / n * off, p[1] - dx / n * off))
    return out


def out_and_back(path, total, gap=7.0):
    half = (total - math.pi * gap / 2) / 2
    fwd = cut(path, half)
    back = list(reversed(offset(fwd, gap)))
    return fwd + back


def simulate(path, pace_s, seed, pauses=(), dt=2.0, wobble=0.06):
    """경로를 따라 달리는 흉내: 속도는 천천히 오르내리고, 위치는 1~2m 흔들린다."""
    rng = random.Random(seed)
    cum = [0.0]
    for i in range(len(path) - 1):
        cum.append(cum[-1] + math.dist(path[i], path[i + 1]))
    total = cum[-1]
    v0 = 1000.0 / pace_s
    s, t, j, pts = 0.0, 0.0, 0, []
    ox = oy = 0.0
    walk = 0.0
    pending = sorted(pauses)
    while True:
        while j < len(cum) - 2 and cum[j + 1] < s:
            j += 1
        seg = (cum[j + 1] - cum[j]) or 1
        u = min(1.0, max(0.0, (s - cum[j]) / seg))
        x = path[j][0] + (path[j + 1][0] - path[j][0]) * u
        y = path[j][1] + (path[j + 1][1] - path[j][1]) * u
        ox = ox * 0.85 + rng.gauss(0, 0.45)
        oy = oy * 0.85 + rng.gauss(0, 0.45)
        pts.append((x + ox, y + oy, t))
        if s >= total:
            break
        if pending and s >= pending[0][0]:
            t += pending[0][1]
            pending.pop(0)
            pts.append((x + ox, y + oy, t))
        walk = walk * 0.97 + rng.gauss(0, 0.012)
        frac = s / total
        v = v0 * (1 + wobble * math.sin(frac * math.pi * 6 + seed) + walk - 0.04 * math.exp(-s / 150) + 0.05 * max(0, frac - 0.9) * 10)
        s = min(total, s + v * dt)
        t += dt
    return pts


def write_gpx(fn, name, pts, lat0, lon0, start):
    rows = []
    for x, y, t in pts:
        la, lo = to_ll(x, y, lat0, lon0)
        ts = (start + timedelta(seconds=t)).strftime("%Y-%m-%dT%H:%M:%SZ")
        rows.append('      <trkpt lat="%.6f" lon="%.6f"><time>%s</time></trkpt>' % (la, lo, ts))
    fn.write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                  '<gpx version="1.1" creator="runee make_routes.py (직접 만든 견본 경로)" xmlns="http://www.topografix.com/GPX/1/1">\n'
                  '  <metadata><name>%s</name><desc>실제 기록이 아닌, 견본용으로 직접 만든 좌표</desc></metadata>\n'
                  '  <trk><name>%s</name><trkseg>\n%s\n  </trkseg></trk>\n</gpx>\n' % (name, name, "\n".join(rows)), encoding="utf-8")


def write_csv(fn, pts, lat0, lon0):
    lines = ["위도,경도,초"]
    for x, y, t in pts:
        la, lo = to_ll(x, y, lat0, lon0)
        lines.append("%.6f,%.6f,%d" % (la, lo, round(t)))
    fn.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    start = datetime(2026, 11, 19, 22, 10, tzinfo=timezone.utc)  # 한국 시간 11-20 07:10

    # 1) 여의도 한강공원 강변 왕복 5km: 북쪽 강변길을 따라 동쪽으로 갔다가 돌아옴
    lat0, lon0 = 37.5290, 126.9330
    # 기준점: 오픈스트리트맵의 강물 남쪽 가장자리(여의도 쪽 강둑)를 따라 0.002도 간격으로 읽은 점
    wp = [(37.53523, 126.916), (37.53483, 126.918), (37.53442, 126.920), (37.53406, 126.922), (37.53352, 126.924),
          (37.53290, 126.926), (37.53209, 126.928), (37.53128, 126.930), (37.53024, 126.932), (37.52885, 126.934),
          (37.52718, 126.936), (37.52548, 126.938), (37.52386, 126.940), (37.52219, 126.942)]
    path = catmull([to_xy(a, b, lat0, lon0) for a, b in wp], step=1.0)
    path = offset(path, 45)  # 강둑에서 45m 안쪽(공원 산책로 쪽)
    route = out_and_back(path, 5000)
    pts = simulate(route, pace_s=6 * 60 + 5, seed=3)
    write_gpx(OUT / "강변왕복-5km.gpx", "여의도 한강공원 강변 왕복 (견본)", pts, lat0, lon0, start)

    # 2) 올림픽공원 순환 3km: 공원 안쪽을 크게 한 바퀴(손으로 찍은 기준점)
    lat0, lon0 = 37.5205, 127.1215
    wp = [(37.5168, 127.1172), (37.5160, 127.1225), (37.5172, 127.1272), (37.5200, 127.1290),
          (37.5232, 127.1278), (37.5250, 127.1240), (37.5246, 127.1190), (37.5226, 127.1150),
          (37.5196, 127.1138)]
    loop = catmull([to_xy(a, b, lat0, lon0) for a, b in wp], closed=True, step=1.0)
    k = 3000 / length(loop)
    loop = [(x * k, y * k) for x, y in loop]
    pts = simulate(loop, pace_s=6 * 60 + 40, seed=7)
    write_gpx(OUT / "공원순환-3km.gpx", "올림픽공원 순환 (견본)", pts, lat0, lon0, start)

    # 3) 도심 10km: 청계광장 → 청계천 따라 동쪽 → 북쪽으로 올라 왕산로·종로 따라 서쪽 → 광화문 → 출발점
    lat0, lon0 = 37.5710, 127.0030
    wp = [(37.56920, 126.97800), (37.56900, 126.98450), (37.56890, 126.99300), (37.56880, 127.00200),
          (37.56930, 127.01000), (37.57030, 127.01800), (37.57180, 127.02500), (37.57330, 127.03050),
          (37.57520, 127.03120), (37.57560, 127.02450), (37.57330, 127.01600), (37.57120, 127.00900),
          (37.57060, 127.00000), (37.57030, 126.99000), (37.57010, 126.98200), (37.57060, 126.97700),
          (37.56990, 126.97680), (37.56925, 126.97760)]
    path = catmull([to_xy(a, b, lat0, lon0) for a, b in wp], step=1.0)
    pts = simulate(path, pace_s=5 * 60 + 45, seed=11, pauses=[(2600, 28), (5900, 35), (8300, 22)])
    write_gpx(OUT / "도심-10km.gpx", "청계천·종로 도심 (견본)", pts, lat0, lon0, start)
    write_csv(OUT / "도심-10km.csv", pts, lat0, lon0)

    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
