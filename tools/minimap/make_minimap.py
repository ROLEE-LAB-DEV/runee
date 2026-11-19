#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""runee 미니맵 달리기 인증 시제품. 쓰는 법은 README.md 참고.

경로 파일(GPX 또는 '위도,경도,초' CSV)과 캐릭터 그림을 넣으면
게임 미니맵 위에서 캐릭터가 그 길을 달리는 인증물을
story.png(1080x1920), feed.png(1080x1350), story.mp4, story.gif 로 만든다.
"""
import argparse, functools, itertools, tempfile, hashlib, importlib.util, json, math, os, re, shutil, subprocess, sys, time
import urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TPL = HERE / "templates"
CACHE = HERE / "cache"
FONT_VF = "C:/Windows/Fonts/NotoSansKR-VF.ttf"
FONT_FALL_B = "C:/Windows/Fonts/malgunbd.ttf"
FONT_FALL = "C:/Windows/Fonts/malgun.ttf"
R_EARTH = 6371008.8
OVERPASS = ["https://overpass-api.de/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter",
            "https://overpass.private.coffee/api/interpreter"]
DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"]


class MapError(Exception):
    """사용자에게 그대로 보여 줄 한국어 오류."""


def say(*a):
    print(*a, flush=True)


# ====================================================================
# 카드 도구(tools/card)에서 캐릭터 배경 지우기를 빌려 쓴다(그 폴더는 고치지 않음).
# ====================================================================
@functools.lru_cache(None)
def card_module():
    p = ROOT / "tools" / "card" / "make_card.py"
    if not p.is_file():
        raise MapError("tools/card/make_card.py 를 찾을 수 없습니다(캐릭터 배경 지우기에 필요).")
    spec = importlib.util.spec_from_file_location("runee_make_card", p)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    m.HERE = HERE  # 지운 결과(cache)를 tools/minimap/cache/ 에 저장하게 바꿈
    return m


def cutout(path, tol=20):
    """배경을 지운 캐릭터(RGBA, 꼭 맞게 잘림)."""
    need_file(path, "캐릭터 그림")
    try:
        with Image.open(path) as src:
            src.load()
            im = src.copy()
    except (OSError, Image.UnidentifiedImageError):
        raise MapError("캐릭터 그림을 열 수 없습니다(깨졌거나 그림 파일이 아님): %s" % path)
    if im.mode in ("RGBA", "LA") and im.getextrema()[-1][0] < 250:
        im = im.convert("RGBA")  # 이미 투명 배경
        bb = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        return im.crop(bb) if bb else im
    return card_module().remove_bg(path, tol=tol)


# ====================================================================
# 입력 해석
# ====================================================================
def need_file(p, what):
    if not p or not Path(p).is_file():
        raise MapError("%s 파일을 찾을 수 없습니다: %s" % (what, p))
    return Path(p)


def parse_time(s):
    m = re.fullmatch(r"\s*(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\s*", str(s))
    if not m:
        raise MapError("시간 형식이 틀렸습니다: '%s' (mm:ss 또는 h:mm:ss, 예 31:40 / 1:02:15)" % s)
    sec = int(m.group(1) or 0) * 3600 + int(m.group(2)) * 60 + int(m.group(3))
    if sec <= 0:
        raise MapError("시간이 0입니다.")
    return sec


def parse_distance(s):
    try:
        d = float(str(s).replace(",", ".").lower().replace("km", "").strip())
    except ValueError:
        raise MapError("거리를 숫자로 읽을 수 없습니다: '%s' (예 5.2)" % s)
    if not math.isfinite(d) or d <= 0 or d > 1000:
        raise MapError("거리는 0보다 크고 1000km 아래인 숫자여야 합니다: %s" % s)
    return d


def fmt_date(s):
    m = re.fullmatch(r"\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*", str(s))
    if not m:
        raise MapError("날짜 형식이 틀렸습니다: '%s' (예 2026-11-20)" % s)
    y, mo, d = map(int, m.groups())
    try:
        datetime(y, mo, d)
    except ValueError:
        raise MapError("없는 날짜입니다: '%s'" % s)
    return "%d.%02d.%02d" % (y, mo, d)


def fmt_time(sec):
    sec = int(round(sec))
    h, r = divmod(sec, 3600)
    m, s = divmod(r, 60)
    return "%d:%02d:%02d" % (h, m, s) if h else "%02d:%02d" % (m, s)


def fmt_pace(km, sec):
    if km <= 0.01:
        return "-'--\""
    p = int(round(sec / km))
    return "%d'%02d\"" % (p // 60, p % 60)


def _iso(s):
    s = s.strip().replace("Z", "+00:00")
    d = datetime.fromisoformat(s)
    if d.tzinfo is None:  # 시간대가 없으면 UTC로 본다(PC 설정에 따라 달라지지 않게)
        d = d.replace(tzinfo=timezone.utc)
    try:
        return d.timestamp()
    except (OverflowError, OSError):
        raise ValueError(s)


def read_gpx(path):
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError as e:
        raise MapError("GPX 파일을 읽을 수 없습니다(형식이 깨짐): %s (%s)" % (path, e))
    pts = []
    new_seg = True
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag in ("trkseg", "rte"):
            new_seg = True  # 구간이 바뀌면 그 사이 직선 거리는 세지 않는다
        if tag in ("trkpt", "rtept"):
            try:
                la, lo = float(el.get("lat")), float(el.get("lon"))
            except (TypeError, ValueError):
                raise MapError("GPX 안에 위도·경도가 없는 점이 있습니다: %s" % path)
            t = None
            for ch in el:
                if ch.tag.split("}")[-1] == "time" and ch.text:
                    try:
                        t = _iso(ch.text)
                    except ValueError:
                        raise MapError("GPX 시간 형식을 읽을 수 없습니다: '%s'" % ch.text)
            pts.append((la, lo, t, new_seg and bool(pts)))
            new_seg = False
    return pts


def read_csv(path):
    pts = []
    text = Path(path).read_text(encoding="utf-8-sig")
    for n, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        cells = [c.strip() for c in line.split(",")]
        if n == 1 and not re.match(r"^-?\d", cells[0]):
            continue  # 머리줄
        if len(cells) < 2:
            raise MapError("CSV %d번째 줄을 읽을 수 없습니다: '%s' (형식: 위도,경도,초)" % (n, line))
        try:
            la, lo = float(cells[0]), float(cells[1])
        except ValueError:
            raise MapError("CSV %d번째 줄의 위도·경도가 숫자가 아닙니다: '%s'" % (n, line))
        t = None
        if len(cells) >= 3 and cells[2]:
            c = cells[2]
            try:
                t = float(c)
            except ValueError:
                try:
                    t = _iso(c)
                except ValueError:
                    raise MapError("CSV %d번째 줄의 시간(초)을 읽을 수 없습니다: '%s'" % (n, c))
        pts.append((la, lo, t))
    return pts


def haversine(la1, lo1, la2, lo2):
    p1, p2 = np.radians(la1), np.radians(la2)
    dp, dl = p2 - p1, np.radians(lo2 - lo1)
    a = np.sin(dp / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * R_EARTH * np.arcsin(np.sqrt(np.clip(a, 0, 1)))


class Route:
    def __init__(self, pts):
        if len(pts) < 2:
            raise MapError("경로에 점이 %d개뿐입니다. 적어도 2개가 필요합니다." % len(pts))
        a = np.array([(p[0], p[1]) for p in pts], dtype=np.float64)
        if not np.isfinite(a).all():
            raise MapError("경로에 숫자가 아닌 좌표(NaN·무한대)가 있습니다.")
        if np.any(np.abs(a[:, 0]) > 90) or np.any(np.abs(a[:, 1]) > 180):
            raise MapError("위도는 -90~90, 경도는 -180~180 이어야 합니다(위도와 경도 순서가 바뀌지 않았는지 보세요).")
        brk = np.array([bool(p[3]) if len(p) > 3 else False for p in pts])
        ts = [p[2] for p in pts]
        if any(t is not None and not math.isfinite(t) for t in ts):
            raise MapError("경로에 숫자가 아닌 시간 값이 있습니다.")
        # GPS 튐: 앞뒤 점에서 300m 넘게 떨어졌는데 앞뒤 점끼리는 가까운 외딴 점은 버림
        keep = np.ones(len(a), bool)
        for i in range(1, len(a) - 1):
            j = i - 1
            while j > 0 and not keep[j]:
                j -= 1
            dp = float(haversine(a[j, 0], a[j, 1], a[i, 0], a[i, 1]))
            dn = float(haversine(a[i, 0], a[i, 1], a[i + 1, 0], a[i + 1, 1]))
            ds = float(haversine(a[j, 0], a[j, 1], a[i + 1, 0], a[i + 1, 1]))
            if dp > 300 and dn > 300 and ds < 0.3 * min(dp, dn) and not brk[i] and not brk[i + 1]:
                keep[i] = False
        self.dropped = int((~keep).sum())
        a, brk = a[keep], brk[keep]
        ts = [t for t, k in zip(ts, keep) if k]
        self.lat, self.lon = a[:, 0], a[:, 1]
        seg = haversine(self.lat[:-1], self.lon[:-1], self.lat[1:], self.lon[1:])
        seg[brk[1:]] = 0.0  # 구간과 구간 사이는 거리에 넣지 않음
        self.cum = np.concatenate([[0.0], np.cumsum(seg)])
        ok = np.array([t is not None for t in ts])
        if ok.all() or (ok.sum() >= 2 and ok.mean() >= 0.5):
            t = np.array([v if v is not None else np.nan for v in ts], dtype=np.float64)
            if not ok.all():  # 일부 빠진 시간은 거리 비율로 메움
                t = np.interp(self.cum, self.cum[ok], t[ok])
            if np.any(np.diff(t) < 0):
                raise MapError("경로의 시간이 거꾸로 가는 곳이 있습니다(점 순서 또는 시간 값 확인).")
            self.t = t - t[0]
        else:
            self.t = None
        self.total = float(self.cum[-1])
        if self.total < 50:
            raise MapError("경로 길이가 %.0fm 로 너무 짧습니다(50m 이상 필요)." % self.total)
        self.lat0, self.lon0 = float(self.lat.mean()), float(self.lon.mean())
        self.x = np.radians(self.lon - self.lon0) * R_EARTH * math.cos(math.radians(self.lat0))
        self.y = np.radians(self.lat - self.lat0) * R_EARTH

    @staticmethod
    def load(path):
        p = need_file(path, "경로")
        ext = p.suffix.lower()
        if ext == ".gpx":
            pts = read_gpx(p)
        elif ext in (".csv", ".txt"):
            pts = read_csv(p)
        else:
            raise MapError("경로 파일은 .gpx 또는 .csv 여야 합니다: %s" % p.name)
        return Route(pts)

    def elapsed(self):
        return None if self.t is None else float(self.t[-1])

    def at(self, s):
        """누적 거리 s(m)에서의 (x, y, t)."""
        s = min(max(s, 0.0), self.total)
        x = float(np.interp(s, self.cum, self.x))
        y = float(np.interp(s, self.cum, self.y))
        t = float(np.interp(s, self.cum, self.t)) if self.t is not None else None
        return x, y, t

    def heading(self, s, w=40.0):
        """진행 방향(도, 북=0 시계방향)."""
        x0, y0, _ = self.at(s - w)
        x1, y1, _ = self.at(s + w)
        if math.hypot(x1 - x0, y1 - y0) < 1:
            return None
        return (math.degrees(math.atan2(x1 - x0, y1 - y0)) + 360) % 360

    def visible(self, hide):
        """출발·도착에서 hide 미터를 뺀 구간 [s0, s1]."""
        if hide <= 0:
            return 0.0, self.total
        if self.total < 2 * hide + 100:
            raise MapError("경로(%.0fm)가 가리기 거리(앞뒤 %dm)에 비해 너무 짧습니다. --hide-ends 를 줄이세요." % (self.total, hide))
        return float(hide), self.total - hide

    def path(self, s0, s1, step=None):
        """s0~s1 구간의 (x, y) 점들(양 끝은 보간)."""
        m = (self.cum > s0) & (self.cum < s1)
        xs = [self.at(s0)[:2]] + list(zip(self.x[m], self.y[m])) + [self.at(s1)[:2]]
        return np.array(xs, dtype=np.float64)


def dir_name(deg):
    return DIRS[int(((deg + 22.5) % 360) // 45)]


# ====================================================================
# 설정 · 글꼴
# ====================================================================
def load_json(p):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise MapError("템플릿 파일이 없습니다: %s" % p)
    except json.JSONDecodeError as e:
        raise MapError("템플릿 JSON 형식이 틀렸습니다: %s (%s)" % (p, e))


def load_theme(name):
    p = Path(name) if name.endswith(".json") else TPL / ("theme-%s.json" % name)
    if not p.is_file():
        have = ", ".join(sorted(f.stem[6:] for f in TPL.glob("theme-*.json")))
        raise MapError("테마 '%s' 가 없습니다. 쓸 수 있는 테마: %s" % (name, have))
    return load_json(p)


LAYOUT = None


@functools.lru_cache(256)
def font(size, weight=800):
    size = max(8, int(size))
    if os.path.isfile(FONT_VF):
        f = ImageFont.truetype(FONT_VF, size)
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
        return f
    p = FONT_FALL_B if weight >= 600 else FONT_FALL
    if os.path.isfile(p):
        return ImageFont.truetype(p, size)
    raise MapError("한글 글꼴(NotoSansKR-VF.ttf, malgun.ttf)을 찾을 수 없습니다.")


def C(c, a=None):
    c = tuple(int(v) for v in c)
    if a is not None:
        return c[:3] + (int(a),)
    return c


def text(d, xy, s, size, fill, anchor="la", weight=800, stroke=0, stroke_fill=None):
    d.text(xy, s, font=font(size, weight), fill=C(fill), anchor=anchor,
           stroke_width=stroke, stroke_fill=C(stroke_fill) if stroke_fill is not None else None)


def rrect(img, box, r, fill=None, outline=None, width=1):
    """반투명 색도 제대로 섞이는 둥근 상자(그 부분만 따로 그려 합침)."""
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    if x1 <= x0 or y1 <= y0:
        return
    lay = Image.new("RGBA", (x1 - x0 + 1, y1 - y0 + 1), (0, 0, 0, 0))
    ImageDraw.Draw(lay).rounded_rectangle([0, 0, x1 - x0, y1 - y0], r, fill=C(fill) if fill else None,
                                          outline=C(outline) if outline else None, width=width)
    img.alpha_composite(lay, (x0, y0))


def soft_shadow(img, p, rx):
    """발밑의 부드러운 그림자."""
    rx = max(8, rx)
    lay = Image.new("RGBA", (int(rx * 2 + 20), 40), (0, 0, 0, 0))
    ImageDraw.Draw(lay).ellipse([10, 13, 10 + rx * 2, 27], fill=(0, 0, 0, 120))
    lay = lay.filter(ImageFilter.GaussianBlur(3))
    img.alpha_composite(lay, (int(p[0] - rx - 10), int(p[1] - 20)))


def text_w(s, size, weight=800):
    b = font(size, weight).getbbox(s)
    return b[2] - b[0]


# ====================================================================
# 그리기 도구(OpenCV로 매끄러운 선 → 색 입혀 합치기)
# ====================================================================
SS = 4  # cv2 shift 비트(1/16 픽셀 정밀도)


def poly_mask(shape, pts, width, closed=False):
    m = np.zeros(shape[:2], np.uint8)
    if len(pts) < 2:
        return m
    p = np.round(np.asarray(pts) * (1 << SS)).astype(np.int32).reshape(-1, 1, 2)
    cv2.polylines(m, [p], closed, 255, max(1, int(round(width))), cv2.LINE_AA, shift=SS)
    return m


def fill_mask(shape, polys):
    m = np.zeros(shape[:2], np.uint8)
    ps = [np.round(np.asarray(p) * (1 << SS)).astype(np.int32).reshape(-1, 1, 2) for p in polys if len(p) >= 3]
    if ps:
        cv2.fillPoly(m, ps, 255, cv2.LINE_AA, shift=SS)
    return m


def circle_mask(shape, c, r):
    m = np.zeros(shape[:2], np.uint8)
    cv2.circle(m, (int(round(c[0] * 16)), int(round(c[1] * 16))), int(round(r * 16)), 255, -1, cv2.LINE_AA, shift=SS)
    return m


def blend(img, mask, color, op=1.0):
    """img: float32 HxWx3, mask: uint8/float HxW."""
    if mask.dtype == np.uint8:
        x, y, w, h = cv2.boundingRect(mask)  # 칠할 곳만 계산(빠르게)
        if w == 0 or h == 0:
            return
        a = mask[y:y + h, x:x + w].astype(np.float32) * (op / 255.0)
    else:
        x, y, h, w = 0, 0, *mask.shape
        a = mask * op
    sub = img[y:y + h, x:x + w]
    col = np.array(color[:3], np.float32)
    a = a[..., None]
    sub -= (sub - col) * a


def glow(mask, sigma):
    return cv2.GaussianBlur(mask, (0, 0), sigma)


def dashed(pts, dash, gap):
    """점 목록을 점선 조각들로."""
    out, cur, acc, on = [], [pts[0]], 0.0, True
    for i in range(len(pts) - 1):
        a, b = np.array(pts[i]), np.array(pts[i + 1])
        L = float(np.hypot(*(b - a)))
        pos = 0.0
        while pos < L:
            lim = dash if on else gap
            step = min(lim - acc, L - pos)
            pos += step
            acc += step
            p = a + (b - a) * (pos / L if L else 1)
            if on:
                cur.append(p)
            if acc >= lim - 1e-6:
                if on and len(cur) > 1:
                    out.append(np.array(cur))
                on, acc, cur = not on, 0.0, [p]
    if on and len(cur) > 1:
        out.append(np.array(cur))
    return out


def gradient(size, top, bottom, glow_c=None):
    w, h = size
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    g = np.array(top, np.float32) * (1 - t) + np.array(bottom, np.float32) * t
    img = np.repeat(g, w, axis=1)
    if glow_c is not None:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        r = np.exp(-(((xx - w * 0.5) / (w * 0.7)) ** 2 + ((yy - h * 0.32) / (h * 0.35)) ** 2))
        a = (r * 0.28)[..., None]
        img = img * (1 - a) + np.array(glow_c, np.float32) * a
    return img


def to_pil(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def rounded_mask(w, h, r, ss=3):
    m = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w * ss - 1, h * ss - 1], r * ss, fill=255)
    return m.resize((w, h), Image.LANCZOS)


# ====================================================================
# 오픈스트리트맵 자료(경로 주변만 한 번 받아 캐시) → 게임풍으로 직접 그림
# ====================================================================
def osm_bbox(route, s_range=None):
    """가린 뒤 남은 길 둘레만(가린 출발·도착 근처 좌표를 밖으로 보내지 않게)."""
    s0, s1 = s_range or (0.0, route.total)
    m = (route.cum >= s0) & (route.cum <= s1)
    la, lo = route.lat[m], route.lon[m]
    if len(la) == 0:
        la, lo = route.lat, route.lon
    la0, la1 = la.min(), la.max()
    lo0, lo1 = lo.min(), lo.max()
    padla = max((la1 - la0) * 0.45, 0.004)
    padlo = max((lo1 - lo0) * 0.45, 0.005)
    q = 0.002
    return (math.floor((la0 - padla) / q) * q, math.floor((lo0 - padlo) / q) * q,
            math.ceil((la1 + padla) / q) * q, math.ceil((lo1 + padlo) / q) * q)


def fetch_osm(route, s_range=None, log=say):
    bb = osm_bbox(route, s_range)
    key = "%.3f_%.3f_%.3f_%.3f" % bb
    cp = CACHE / ("osm-%s.json" % key)
    # 요청 영역을 통째로 담은 캐시가 있으면 그것을 씀(다시 받지 않음). 깨진 캐시는 없는 것으로 봄
    for f in sorted(CACHE.glob("osm-*.json")):
        try:
            c = [float(v) for v in f.stem[4:].split("_")]
        except ValueError:
            continue
        if len(c) == 4 and c[0] <= bb[0] + 1e-9 and c[1] <= bb[1] + 1e-9 and c[2] >= bb[2] - 1e-9 and c[3] >= bb[3] - 1e-9:
            try:
                js = json.loads(f.read_text(encoding="utf-8"))
                if "elements" in js:
                    log("  지도 자료: 저장해 둔 것 사용 (%s)" % f.name)
                    return js
            except (OSError, ValueError):
                log("  · 저장해 둔 지도 자료가 깨져 있어 무시합니다: %s" % f.name)
    b = "(%.4f,%.4f,%.4f,%.4f)" % bb
    q = ("[out:json][timeout:90];("
         'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|footway|cycleway|path|track|service)$"]%s;'
         'way["natural"="water"]%s;relation["natural"="water"]%s;way["waterway"~"^(river|stream|canal)$"]%s;'
         'way["leisure"~"^(park|garden|pitch|track|stadium)$"]%s;relation["leisure"="park"]%s;'
         'way["landuse"~"^(grass|forest|recreation_ground|meadow)$"]%s;way["natural"="wood"]%s;'
         'way["building"]%s;);out geom qt;') % ((b,) * 9)
    data = urllib.parse.urlencode({"data": q}).encode()
    last = None
    for url in OVERPASS:
        try:
            log("  지도 자료 받는 중: %s" % url.split("/")[2])
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "runee-minimap-prototype/0.1"})
            with urllib.request.urlopen(req, timeout=100) as r:
                raw = r.read()
            js = json.loads(raw)
            if "elements" not in js:
                raise ValueError("응답에 자료가 없음")
            CACHE.mkdir(exist_ok=True)
            cp.write_bytes(raw)
            log("  지도 자료 저장: %s (%d개, %d KB)" % (cp.name, len(js["elements"]), len(raw) // 1024))
            return js
        except Exception as e:  # 서버가 바쁘거나 네트워크가 없음
            last = e
            log("  · 실패: %s" % str(e)[:90])
    raise MapError("오픈스트리트맵 자료를 받지 못했습니다(%s)." % str(last)[:80])


def _rings(members):
    """관계(relation)의 바깥 조각들을 이어 닫힌 고리로."""
    segs = [list(m) for m in members if len(m) >= 2]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while changed and cur[0] != cur[-1]:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]:
                    cur += s[1:]
                elif s[-1] == cur[-1]:
                    cur += s[::-1][1:]
                elif s[-1] == cur[0]:
                    cur = s[:-1] + cur
                elif s[0] == cur[0]:
                    cur = s[::-1][:-1] + cur
                else:
                    continue
                segs.pop(i)
                changed = True
                break
        rings.append(cur)
    return rings


def osm_features(js):
    """요소들을 (종류, 점목록[(lat,lon)], 닫힘여부) 로 정리."""
    feats = []
    for el in js.get("elements", []):
        tg = el.get("tags", {})
        if el["type"] == "way" and "geometry" in el:
            g = [(p["lat"], p["lon"]) for p in el["geometry"]]
            closed = len(g) > 3 and g[0] == g[-1]
            kind = classify(tg)
            if kind:
                feats.append((kind, g, closed))
        elif el["type"] == "relation":
            kind = classify(tg)
            if kind not in ("water", "park"):
                continue
            outers = [[(p["lat"], p["lon"]) for p in m.get("geometry", [])] for m in el.get("members", [])
                      if m.get("role") == "outer" and m.get("geometry")]
            for ring in _rings([[tuple(x) for x in o] for o in outers]):
                feats.append((kind, ring, True))
    return feats


def classify(tg):
    hw = tg.get("highway")
    if hw:
        if hw in ("motorway", "trunk", "primary", "secondary"):
            return "road_major"
        if hw in ("tertiary", "residential", "unclassified", "living_street", "service"):
            return "road_minor"
        return "path"
    if tg.get("natural") == "water" or tg.get("water"):
        return "water"
    if tg.get("waterway"):
        return "waterway"
    if tg.get("leisure") in ("park", "garden", "pitch", "track", "stadium") or tg.get("landuse") in ("grass", "forest", "recreation_ground", "meadow") or tg.get("natural") == "wood":
        return "park"
    if tg.get("building"):
        return "building"
    return None


# ====================================================================
# 미니맵
# ====================================================================
class MiniMap:
    """경로 하나를 정해진 크기의 지도 상자에 맞춰 그린다."""

    def __init__(self, route, w, h, theme, margin, top_extra=0, s_range=None, feats=None, credit=False):
        self.route, self.w, self.h, self.th = route, w, h, theme
        self.s0, self.s1 = s_range or (0.0, route.total)
        full = route.path(self.s0, self.s1)  # 가린 구간은 지도 범위 계산에도 쓰지 않음
        minx, miny = full.min(0)
        maxx, maxy = full.max(0)
        bw, bh = max(maxx - minx, 30), max(maxy - miny, 30)
        mt, mb, ml, mr = margin + top_extra, margin + 30, margin, margin
        self.scale = min((w - ml - mr) / bw, (h - mt - mb) / bh)
        cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
        self.ox = ml + (w - ml - mr) / 2 - cx * self.scale
        self.oy = mt + (h - mt - mb) / 2 + cy * self.scale
        self.feats, self.credit = feats, credit
        self.vis = self.px(route.path(self.s0, self.s1))
        self.vis_cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(self.vis, axis=0).T))])
        self.vis_s = self._vis_s()
        self.base = self._base()

    def px(self, xy):
        xy = np.asarray(xy, dtype=np.float64)
        return np.stack([self.ox + xy[..., 0] * self.scale, self.oy - xy[..., 1] * self.scale], -1)

    def pos(self, s):
        x, y, _ = self.route.at(s)
        return self.px([x, y])

    def _vis_s(self):
        # 보이는 점마다 경로상의 누적 거리
        r = self.route
        m = (r.cum > self.s0) & (r.cum < self.s1)
        return np.concatenate([[self.s0], r.cum[m], [self.s1]])

    def done_path(self, s):
        """s 미터까지 지나온 보이는 구간(픽셀 점들)."""
        if s <= self.s0:
            return None
        s = min(s, self.s1)
        k = int(np.searchsorted(self.vis_s, s))
        pts = list(self.vis[:k])
        pts.append(self.pos(s))
        return np.array(pts) if len(pts) >= 2 else None

    # ---------- 바탕(배경·격자/지도·남은 길·깃발) ----------
    def _base(self):
        th, w, h = self.th, self.w, self.h
        img = gradient((w, h), th["map_bg"], th["map_bg2"])
        if self.feats:
            self._draw_osm(img)
        else:
            self._draw_grid(img)
        # 안쪽 가장자리 어둡게(비네트)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        v = np.clip((np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2)) - 0.75) / 0.6, 0, 1) ** 1.5
        blend(img, (v * 255).astype(np.uint8), th["map_bg2"], 0.65)
        # 남은 길: 점선
        for seg in dashed(self.vis, 16, 11):
            blend(img, poly_mask(img.shape, seg, 6), th["route_future"], th["route_future_alpha"])
        return img

    def _draw_grid(self, img):
        th = self.th
        span = max(self.w, self.h) / self.scale
        step = next((s for s in (50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000) if span / s <= 9), 100000)
        x0m = -self.ox / self.scale
        x1m = (self.w - self.ox) / self.scale
        y1m = self.oy / self.scale
        y0m = (self.oy - self.h) / self.scale
        m = np.zeros(img.shape[:2], np.uint8)
        dots = np.zeros(img.shape[:2], np.uint8)
        xs = [k * step for k in range(int(math.floor(x0m / step)), int(math.ceil(x1m / step)) + 1)]
        ys = [k * step for k in range(int(math.floor(y0m / step)), int(math.ceil(y1m / step)) + 1)]
        for xm in xs:
            X = self.ox + xm * self.scale
            cv2.line(m, (int(X * 16), 0), (int(X * 16), self.h * 16), 255, 2, cv2.LINE_AA, shift=SS)
        for ym in ys:
            Y = self.oy - ym * self.scale
            cv2.line(m, (0, int(Y * 16)), (self.w * 16, int(Y * 16)), 255, 2, cv2.LINE_AA, shift=SS)
        for xm in xs:
            for ym in ys:
                cv2.circle(dots, (int((self.ox + xm * self.scale) * 16), int((self.oy - ym * self.scale) * 16)), 4 * 16, 255, -1, cv2.LINE_AA, shift=SS)
        blend(img, m, th["grid"], 0.9)
        blend(img, dots, th["grid_dot"], 0.9)
        self.grid_step = step

    def _ll_px(self, g):
        r = self.route
        g = np.asarray(g, dtype=np.float64)
        x = np.radians(g[:, 1] - r.lon0) * R_EARTH * math.cos(math.radians(r.lat0))
        y = np.radians(g[:, 0] - r.lat0) * R_EARTH
        return self.px(np.stack([x, y], -1))

    def _draw_osm(self, img):
        th = self.th["osm"]
        sh = img.shape
        blend(img, np.full(sh[:2], 255, np.uint8), th["land"], 1.0)
        mpp = 1 / self.scale  # 1픽셀이 몇 미터인가
        groups = {}
        for kind, g, closed in self.feats:
            groups.setdefault(kind, []).append((self._ll_px(g), closed))
        # 공원·물(면)
        for kind, col, edge in (("park", th["park"], th["park_edge"]), ("water", th["water"], th["water_edge"])):
            polys = [p for p, c in groups.get(kind, []) if c]
            if polys:
                blend(img, fill_mask(sh, polys), col, 1.0)
                e = np.zeros(sh[:2], np.uint8)
                for p in polys:
                    e = np.maximum(e, poly_mask(sh, p, 3, closed=True))
                blend(img, e, edge, 0.8)
        for p, c in groups.get("waterway", []):
            blend(img, poly_mask(sh, p, max(3, 12 / mpp)), th["water"], 1.0)
        # 건물: 그림자 + 윗면(조금 들려 보이게)
        bl = [p for p, c in groups.get("building", []) if c]
        if bl:
            off = np.array([2.5, 3.0])
            blend(img, fill_mask(sh, [p + off for p in bl]), th["building_shadow"], 0.55)
            blend(img, fill_mask(sh, bl), th["building"], 1.0)
            blend(img, fill_mask(sh, [p - off * 0.4 for p in bl]), th["building_top"], 0.6)
        # 길: 테두리 + 속
        for kind, wm, wmin, col in (("path", 4, 1.5, th["path"]), ("road_minor", 9, 2.5, th["road_minor"]), ("road_major", 18, 4.5, th["road_major"])):
            items = groups.get(kind, [])
            if not items:
                continue
            wpx = max(wmin, min(wm / mpp, wm * 1.6))
            cas = np.zeros(sh[:2], np.uint8)
            core = np.zeros(sh[:2], np.uint8)
            for p, c in items:
                if kind != "path":
                    cas = np.maximum(cas, poly_mask(sh, p, wpx + 3))
                core = np.maximum(core, poly_mask(sh, p, wpx))
            if kind != "path":
                blend(img, cas, th["road_casing"], 0.8)
            blend(img, core, col, 0.95 if kind != "path" else 0.7)

    # ---------- 위에 얹는 장식(테두리·나침반·축척) ----------
    def overlay(self):
        th, w, h = self.th, self.w, self.h
        ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        # 나침반(오른쪽 위)
        r = 44
        cx, cy = w - 30 - r, 30 + r
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=C(th["compass_fill"]), outline=C(th["compass_ring"]), width=4)
        for k in range(8):
            a = math.radians(k * 45)
            r0 = r - (12 if k % 2 == 0 else 8)
            d.line([cx + math.sin(a) * r0, cy - math.cos(a) * r0, cx + math.sin(a) * (r - 4), cy - math.cos(a) * (r - 4)], fill=C(th["compass_ring"]), width=3)
        d.polygon([(cx, cy - r + 12), (cx - 11, cy), (cx + 11, cy)], fill=C(th["needle_n"]))
        d.polygon([(cx, cy + r - 12), (cx - 11, cy), (cx + 11, cy)], fill=C(th["needle_s"]))
        d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=C(th["compass_ring"]))
        text(d, (cx, cy - r - 2), "N", 26, th["needle_n"], anchor="md", weight=900, stroke=3, stroke_fill=th["compass_fill"][:3])
        # 축척 막대(왼쪽 아래)
        target = w * 0.22 / self.scale
        L = next((v for v in (50000, 20000, 10000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 20) if v <= target * 1.15), 20)
        px_len = L * self.scale
        x0, y0 = 34, h - 42
        d.rounded_rectangle([x0 - 10, y0 - 46, x0 + px_len + 10, y0 + 18], 12, fill=C(th["compass_fill"]))
        n = 4
        for i in range(n):
            d.rectangle([x0 + px_len * i / n, y0, x0 + px_len * (i + 1) / n, y0 + 9], fill=C(th["scale_fill"] if i % 2 == 0 else th["scale_alt"]))
        d.rectangle([x0, y0, x0 + px_len, y0 + 9], outline=C(th["scale_fill"]), width=2)
        lab = ("%d km" % (L // 1000)) if L >= 1000 else ("%d m" % L)
        text(d, (x0, y0 - 6), lab, 26, th["scale_fill"], anchor="ld", weight=800)
        if self.credit:
            text(d, (w - 18, h - 14), "© OpenStreetMap contributors", 17, self.th["osm"]["credit"], anchor="rd", weight=500)
        return ov

    def frame_layer(self, pad):
        """지도 바깥 테두리(게임 창틀)."""
        th = self.th
        fp = th["frame_px"]
        W, H = self.w + pad * 2, self.h + pad * 2
        ss = 3
        im = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        r = th["radius"]
        d.rounded_rectangle([0, 0, W * ss - 1, H * ss - 1], (r + pad) * ss, outline=C(th["frame_outer"], 255), width=(pad - fp) * ss + 3)
        o = (pad - fp) * ss
        d.rounded_rectangle([o, o, W * ss - 1 - o, H * ss - 1 - o], (r + fp) * ss, outline=C(th["frame"], 255), width=fp * ss)
        o2 = pad * ss
        d.rounded_rectangle([o2, o2, W * ss - 1 - o2, H * ss - 1 - o2], r * ss, outline=C(th["frame_inner"], 255), width=3 * ss)
        return im.resize((W, H), Image.LANCZOS)


# ---------- 깃발·km 표시 ----------
def draw_flag(d, x, y, color, pole, checker=False, size=1.0):
    s = size
    d.line([x, y, x, y - 54 * s], fill=C(pole, 255), width=max(2, int(5 * s)))
    if checker:
        fw, fh, n = 38 * s, 26 * s, 4
        for i in range(n):
            for j in range(3):
                c = (255, 255, 255, 255) if (i + j) % 2 == 0 else (24, 24, 32, 255)
                d.rectangle([x + i * fw / n, y - 54 * s + j * fh / 3, x + (i + 1) * fw / n, y - 54 * s + (j + 1) * fh / 3], fill=c)
        d.rectangle([x, y - 54 * s, x + fw, y - 54 * s + fh], outline=C(color, 255), width=max(2, int(3 * s)))
    else:
        d.polygon([(x, y - 54 * s), (x + 40 * s, y - 43 * s), (x, y - 30 * s)], fill=C(color, 255), outline=C(pole, 255))
    d.ellipse([x - 6 * s, y - 6 * s, x + 6 * s, y + 6 * s], fill=C(color, 255), outline=C(pole, 255), width=2)


def km_points(mm, off=30):
    """1km마다 (번호, 거리, 길 위 점, 표시 위치). 표시는 진행 방향 오른쪽으로 비켜 둔다(왕복 코스에서 겹치지 않게)."""
    out = []
    k = 1
    while k * 1000 < mm.route.total - 150:
        s = k * 1000.0
        if mm.s0 < s < mm.s1:
            p = mm.pos(s)
            hd = mm.route.heading(s, 60)
            q = p
            if hd is not None:
                a = math.radians(hd)
                q = p + np.array([math.cos(a), math.sin(a)]) * off
            out.append((k, s, p, q))
        k += 1
    return out


def draw_km(d, k, p, th, lit, size=1.0, anchor=None):
    r = 19 * size
    x, y = p
    if anchor is not None:
        d.line([anchor[0], anchor[1], x, y], fill=C(th["km_line"] if lit else th["km_dim_line"], 255), width=max(2, int(3 * size)))
        d.ellipse([anchor[0] - 4 * size, anchor[1] - 4 * size, anchor[0] + 4 * size, anchor[1] + 4 * size], fill=C(th["km_line"] if lit else th["km_dim_line"], 255))
    d.ellipse([x - r, y - r, x + r, y + r], fill=C(th["km_fill"], 235 if lit else 200),
              outline=C(th["km_line"] if lit else th["km_dim_line"], 255), width=max(2, int(4 * size)))
    text(d, (x, y + 1), str(k), int(22 * size), th["km_text"] if lit else th["km_dim_text"], anchor="mm", weight=900)


def draw_route_done(img, mm, s, th, width=9):
    pts = mm.done_path(s)
    if pts is None:
        return
    m = poly_mask(img.shape, pts, width)
    g = glow(poly_mask(img.shape, pts, width * 2.2), 9)
    blend(img, g, th["route_glow"], 0.85)
    blend(img, m, th["route_done"], 1.0)
    blend(img, poly_mask(img.shape, pts, max(2, width * 0.3)), th["route_core"], 0.9)


# ====================================================================
# 캐릭터 조각
# ====================================================================
def outlined(ch, px, color=(255, 255, 255, 255)):
    a = ch.getchannel("A")
    big = a.filter(ImageFilter.MaxFilter(px * 2 + 1)).filter(ImageFilter.GaussianBlur(0.8))
    base = Image.new("RGBA", ch.size, C(color))
    base.putalpha(big)
    base.alpha_composite(ch)
    return base


def make_sprite(ch, height, outline=4):
    ch = ch.copy()
    s = height / ch.height
    ch = ch.resize((max(1, int(ch.width * s)), int(height)), Image.LANCZOS)
    pad = outline + 3
    canvas = Image.new("RGBA", (ch.width + pad * 2, ch.height + pad * 2), (0, 0, 0, 0))
    canvas.alpha_composite(ch, (pad, pad))
    return outlined(canvas, outline)


def fit_into(ch, w, h):
    s = min(w / ch.width, h / ch.height)
    return ch.resize((max(1, int(ch.width * s)), max(1, int(ch.height * s))), Image.LANCZOS)


# ====================================================================
# 장면 만들기
# ====================================================================
class Job:
    def __init__(self, a):
        global LAYOUT
        LAYOUT = load_json(TPL / "layout.json") if not a.layout else load_json(a.layout)
        self.a = a
        self.th = load_theme(a.theme)
        self.route = Route.load(a.route)
        self.date = fmt_date(a.date)
        self.place = (a.place or "").strip()
        self.nick = (a.nickname or "").strip()
        if a.hide_ends < 0:
            raise MapError("--hide-ends 는 0 이상이어야 합니다.")
        self.s_range = self.route.visible(a.hide_ends)
        self.km = parse_distance(a.distance) if a.distance else self.route.total / 1000
        if a.time:
            self.sec = parse_time(a.time)
        elif self.route.elapsed():
            self.sec = self.route.elapsed()
        else:
            raise MapError("경로에 시간이 없습니다. --time 31:40 처럼 달린 시간을 넣어 주세요.")
        # 경로 길이와 넣은 거리가 다를 때 숫자 올라가는 속도를 맞추는 비율
        self.dist_k = self.km * 1000 / self.route.total
        self.time_k = self.sec / self.route.elapsed() if self.route.elapsed() else None
        self.char = cutout(a.character)
        self.portrait = cutout(a.portrait) if a.portrait else self.char
        self.feats = None
        self.map_mode = a.map
        if a.map == "osm":
            try:
                self.feats = osm_features(fetch_osm(self.route, self.s_range))
                if not self.feats:
                    raise MapError("경로 주변에 그릴 지도 자료가 없습니다.")
            except MapError as e:
                say("  ! %s 지도 없이(--map none) 만듭니다." % e)
                self.map_mode = "none"
                self.feats = None
        elif a.map != "none":
            raise MapError("--map 은 none 또는 osm 이어야 합니다.")

    # ----- 숫자 -----
    def t_at(self, s):
        """경로 s 미터 지점까지 걸린 시간(초)."""
        if self.route.t is not None:
            return self.route.at(s)[2] * (self.time_k or 1)
        return self.sec * s / self.route.total

    def pace_at(self, s, w=150.0):
        a, b = max(0, s - w), min(self.route.total, s + w)
        if b - a < 50:
            return self.sec / self.km
        return (self.t_at(b) - self.t_at(a)) / ((b - a) / 1000 * self.dist_k)

    # ----- 공통 머리글 -----
    def header(self, d, W, y, title):
        th = self.th
        text(d, (60, y), title, 34, th["accent"], anchor="ls", weight=900)
        sub = self.date + ("  ·  " + self.place if self.place else "")
        text(d, (60, y + 50), sub, 34, th["sub"], anchor="ls", weight=600)
        if self.nick:
            s = self.nick
            tw = text_w(s, 34, 800)
            x1 = W - 60
            d.rounded_rectangle([x1 - tw - 44, y - 34, x1, y + 22], 28, fill=C(th["chip_fill"]))
            text(d, (x1 - tw / 2 - 22, y - 6), s, 34, th["chip_text"], anchor="mm", weight=800)

    @functools.lru_cache(2)
    def video_map(self):
        V = LAYOUT["video"]
        return V["map"], self.map_for(V["map"], V["map_margin"], top_extra=V["sprite_h"] - V["map_margin"] + 30)

    def map_for(self, box, margin, top_extra=0):
        x, y, w, h = box
        return MiniMap(self.route, w, h, self.th, margin, top_extra, self.s_range, self.feats, credit=self.feats is not None)

    def paste_map(self, frame, mm, img_arr, box, overlay, frame_layer):
        x, y, w, h = box
        pad = self.th["frame_px"] + 8
        mapim = to_pil(img_arr).convert("RGBA")
        mapim.alpha_composite(overlay)
        frame.alpha_composite(self._shadow(w, h), (x - 40, y - 40))
        frame.paste(mapim, (x, y), self._rmask(w, h))
        frame.alpha_composite(frame_layer, (x - pad, y - pad))

    @functools.lru_cache(8)
    def _shadow(self, w, h):
        sh = Image.new("RGBA", (w + 80, h + 80), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([40, 52, w + 40, h + 52], self.th["radius"], fill=(0, 0, 0, 110))
        return sh.filter(ImageFilter.GaussianBlur(18))

    @functools.lru_cache(8)
    def _rmask(self, w, h):
        return rounded_mask(w, h, self.th["radius"])

    def flags_and_km(self, d, mm, s_now=None, size=1.0):
        th = self.th
        for k, s, p, q in km_points(mm, 30 * size):
            draw_km(d, k, q, th, s_now is None or s_now >= s, size, anchor=p)
        p0, p1 = mm.pos(mm.s0), mm.pos(mm.s1)
        gap = np.hypot(*(p1 - p0))
        if gap < 70 * size:  # 왕복·순환 코스: 두 깃발이 겹치지 않게 좌우로 벌림
            mid = (p0 + p1) / 2
            p0 = mid - np.array([30, 0]) * size
            p1 = mid + np.array([12, 0]) * size
        draw_flag(d, *p0, th["start"], th["pole"], size=size)
        draw_flag(d, *p1, th["finish"], th["pole"], checker=True, size=size)

    # ----- 마지막 화면(= 그림 한 장) -----
    def render_final(self, fmt, with_portrait=True, portrait_dx=0):
        L = LAYOUT[fmt]
        th = self.th
        W, H = L["size"]
        frame = to_pil(gradient((W, H), th["bg_top"], th["bg_bottom"], th.get("bg_glow"))).convert("RGBA")
        d = ImageDraw.Draw(frame)
        self.header(d, W, L["header_y"], "오늘의 달리기 완료!")
        if fmt == "story":  # 영상과 같은 지도 위치·축척 → 영상 끝 장면이 자연스럽게 이어짐
            box, mm = self.video_map()
        else:
            box = L["map"]  # 도착점 캐릭터(0.8배)의 머리가 지도 위로 잘리지 않게 위쪽 여백을 더 줌
            mm = self.map_for(box, L["map_margin"], top_extra=max(0, int(LAYOUT["video"]["sprite_h"] * 0.8) - L["map_margin"] + 20))
        img = mm.base.copy()
        draw_route_done(img, mm, mm.s1, th, width=8)
        mi = to_pil(img).convert("RGBA")
        md = ImageDraw.Draw(mi)
        self.flags_and_km(md, mm, None, size=0.9)
        # 도착점에 선 작은 캐릭터(영상 끝 장면과 이어지게)
        p = mm.pos(mm.s1)
        sp = make_sprite(self.char, LAYOUT["video"]["sprite_h"] * (1 if fmt == "story" else 0.8))
        if (self.route.heading(mm.s1) or 90) > 180:
            sp = sp.transpose(Image.FLIP_LEFT_RIGHT)
        soft_shadow(mi, p, 26)
        mi.alpha_composite(sp, (int(p[0] - sp.width / 2), int(p[1] - sp.height + 10)))
        self.paste_map(frame, mm, np.asarray(mi.convert("RGB"), np.float32), box, mm.overlay(), mm.frame_layer(th["frame_px"] + 8))
        d = ImageDraw.Draw(frame)
        # 숫자
        x, y = L["stats_x"], L["stats_y"]
        ds, us = L["distance_size"], L["unit_size"]
        text(d, (x, y), "거리", L["row_label"], th["sub"], anchor="lt", weight=700)
        num = "%.2f" % self.km
        while ds > 60 and x + text_w(num, ds, 900) + 10 + text_w("km", us, 900) > W - 40:
            ds -= 4  # 10km 넘으면 숫자가 길어져서 줄임
        text(d, (x - 4, y + 34 + ds * 0.86), num, ds, th["text"], anchor="ls", weight=900)
        nw = text_w(num, ds, 900)
        text(d, (x + nw + 10, y + 34 + ds * 0.86), "km", us, th["accent"], anchor="ls", weight=900)
        ry = y + 34 + ds + 28
        rows = [("시간", fmt_time(self.sec)), ("평균 페이스", fmt_pace(self.km, self.sec) + " /km")]
        for lab, val in rows:
            text(d, (x, ry), lab, L["row_label"], th["sub"], anchor="lt", weight=700)
            text(d, (x, ry + L["row_label"] + 8), val, L["row_value"], th["text"], anchor="lt", weight=900)
            ry += L["row_gap"]
        if self.a.hide_ends > 0:
            text(d, (x, ry + 6), "출발·도착 %dm 가림" % self.a.hide_ends, 24, th["sub"], anchor="lt", weight=500)
        text(d, (W - 60, L["brand_y"]), "runee", 30, th["sub"], anchor="rs", weight=900)
        if with_portrait:
            self.paste_portrait(frame, fmt, portrait_dx)
        return frame

    @functools.lru_cache(4)
    def _portrait(self, fmt):
        bx, by, bw, bh = LAYOUT[fmt]["portrait_box"]
        p = fit_into(self.portrait, bw, bh)
        return outlined(p, 6, C(self.th["text"], 255) if self.th["text"][0] > 128 else (255, 255, 255, 255))

    def paste_portrait(self, frame, fmt, dx=0):
        bx, by, bw, bh = LAYOUT[fmt]["portrait_box"]
        p = self._portrait(fmt)
        x = bx + (bw - p.width) // 2 + int(dx)
        y = by + bh - p.height + 6
        if x >= 0:
            frame.alpha_composite(p, (x, y))
        elif -x < p.width:
            frame.alpha_composite(p.crop((-x, 0, p.width, p.height)), (0, y))

    # ----- 영상 -----
    def video_frames(self, seconds):
        L = LAYOUT["video"]
        th = self.th
        W, H = L["size"]
        fps = L["fps"]
        n = int(round(seconds * fps))
        t_intro, t_pop, t_fade = L["intro"], L["finish_pop"], L["crossfade"]
        t_run = seconds - t_intro - t_pop - t_fade - L["hold_min"]
        if t_run < 3:
            raise MapError("영상 길이가 너무 짧습니다(8~12초 권장).")
        sp_h = L["sprite_h"]
        box, mm = self.video_map()
        overlay, flayer = mm.overlay(), mm.frame_layer(th["frame_px"] + 8)
        spr = make_sprite(self.char, sp_h)
        spr_l = spr.transpose(Image.FLIP_LEFT_RIGHT)
        bg = to_pil(gradient((W, H), th["bg_top"], th["bg_bottom"], th.get("bg_glow"))).convert("RGBA")
        bd = ImageDraw.Draw(bg)
        self.header(bd, W, L["header_y"], "오늘의 달리기")
        # 아래 상자 틀(고정)
        bx0, by0 = 60, L["boxes_y"]
        bw = (W - 120 - 2 * 24) / 3
        for i in range(3):
            x = bx0 + i * (bw + 24)
            rrect(bg, [x, by0, x + bw, by0 + L["box_h"]], 26, th["panel_fill"], th["panel_line"], 3)
        text(bd, (W / 2, 1880), "runee", 30, th["sub"], anchor="ms", weight=900)
        final = self.render_final("story", with_portrait=False)
        s_a, s_b = mm.s0, mm.s1
        trail = []
        facing = 1
        for f in range(n):
            t = f / fps
            if t < t_intro:
                ph, u = "intro", t / t_intro
                s = s_a
            elif t < t_intro + t_run:
                ph, u = "run", (t - t_intro) / t_run
                e = u * u * (3 - 2 * u) * 0.25 + u * 0.75  # 출발·도착에서 살짝 천천히
                s = s_a + (s_b - s_a) * e
            elif t < t_intro + t_run + t_pop:
                ph, u = "pop", (t - t_intro - t_run) / t_pop
                s = s_b
            else:
                ph, u = "final", (t - t_intro - t_run - t_pop)
                s = s_b
            if ph == "final" and u >= t_fade:
                fr = final.copy()
                k = min(1.0, (u - t_fade) / 0.45)
                k = 1 - (1 - k) ** 3
                self.paste_portrait(fr, "story", dx=-(1 - k) * 600)
                yield fr.convert("RGB")
                continue
            # --- 지도 ---
            img = mm.base.copy()
            if ph == "intro":
                img = img * (0.55 + 0.45 * u) + np.array(th["map_bg2"], np.float32) * (0.45 - 0.45 * u)
            draw_route_done(img, mm, s, th)
            p = mm.pos(s)
            trail.append(p)
            trail = trail[-L["trail_len"]:]
            if ph == "run" and len(trail) > 2:
                tm = np.zeros(img.shape[:2], np.uint8)
                for i, q in enumerate(trail[:-1]):
                    k = (i + 1) / len(trail)
                    cv2.circle(tm, (int(q[0] * 16), int(q[1] * 16)), int((4 + 10 * k) * 16), int(255 * k), -1, cv2.LINE_AA, shift=SS)
                blend(img, glow(tm, 5), th["trail"], 0.9)
            hd = self.route.heading(s) if ph != "intro" else self.route.heading(s_a + 30)
            # 발밑 표시: 빛나는 고리 + 진행 방향 화살
            ring = np.zeros(img.shape[:2], np.uint8)
            cv2.ellipse(ring, (int(p[0] * 16), int(p[1] * 16)), (30 * 16, 12 * 16), 0, 0, 360, 255, 4, cv2.LINE_AA, shift=SS)
            blend(img, glow(ring, 3), th["player_ring"], 0.8)
            blend(img, ring, th["player_ring"], 0.95)
            mi = to_pil(img).convert("RGBA")
            md = ImageDraw.Draw(mi)
            self.flags_and_km(md, mm, s)
            if hd is not None:
                a = math.radians(hd)
                fx, fy = math.sin(a), -math.cos(a)
                tip = (p[0] + fx * 50, p[1] + fy * 22)
                bx, by = p[0] + fx * 34, p[1] + fy * 15
                nx, ny = -fy, fx
                md.polygon([tip, (bx + nx * 10, by + ny * 5), (bx - nx * 10, by - ny * 5)], fill=C(th["player_ring"], 255))
                dx = math.sin(a)
                if dx < -0.2:
                    facing = -1
                elif dx > 0.2:
                    facing = 1
            # 캐릭터
            sp = spr if facing > 0 else spr_l
            if ph == "run":
                bob = abs(math.sin(f * math.pi / 4.5)) * L["bob_px"]
                rot = math.sin(f * math.pi / 4.5) * 3 * facing
                sp = sp.rotate(rot, Image.BICUBIC, expand=True)
            elif ph == "pop":
                bob = abs(math.sin(u * math.pi)) * 40  # 도착 점프
            else:
                bob = 0
            soft_shadow(mi, p, 26 - bob * 0.6)
            mi.alpha_composite(sp, (int(p[0] - sp.width / 2), int(p[1] - sp.height + 10 - bob)))
            # 출발·완주 글자
            if ph == "intro" and u > 0.25:
                self.pop_text(md, mm, "출발!", (u - 0.25) / 0.75, th["accent2"])
            if ph in ("pop", "final"):
                self.pop_text(md, mm, "완주!", min(1, u / 0.35) if ph == "pop" else 1, th["accent"])
            fr = bg.copy()
            self.paste_map(fr, mm, np.asarray(mi.convert("RGB"), np.float32), box, overlay, flayer)
            self.hud(fr, s, hd, ph)
            if ph == "final":
                k = min(1.0, u / t_fade)
                fr = Image.blend(fr, final, k * k * (3 - 2 * k))
            yield fr.convert("RGB")

    def pop_text(self, d, mm, s, u, color):
        sc = 0.6 + 0.55 * math.sin(min(1, u) * math.pi / 2) - 0.15 * max(0, u - 0.6)
        size = int(LAYOUT["video"]["pop_size"] * sc)
        text(d, (mm.w / 2, mm.h * 0.5), s, size, color, anchor="mm", weight=900, stroke=10, stroke_fill=self.th["frame_outer"])

    def hud(self, fr, s, hd, ph):
        L = LAYOUT["video"]
        th = self.th
        W = L["size"][0]
        d = ImageDraw.Draw(fr)
        s_disp = 0 if ph == "intro" else s
        km = s_disp * self.dist_k / 1000
        sec = self.t_at(s_disp) if s_disp > 0 else 0
        if ph in ("pop", "final"):
            km, sec = self.km, self.sec
        num = "%.2f" % km
        ds, us = L["distance_size"], L["unit_size"]
        y = L["distance_y"] + ds * 0.78
        nw = text_w(num, ds, 900)
        uw = text_w("km", us, 900)
        x0 = W / 2 - (nw + 14 + uw) / 2
        text(d, (W / 2, L["distance_y"] - 40), "거리", 34, th["sub"], anchor="ms", weight=700)
        text(d, (x0, y), num, ds, th["text"], anchor="ls", weight=900)
        text(d, (x0 + nw + 14, y), "km", us, th["accent"], anchor="ls", weight=900)
        # 진행 막대(1km마다 눈금)
        px, py, pw, ph_ = L["progress"]
        rrect(fr, [px, py, px + pw, py + ph_], ph_ // 2, C(th["panel_line"][:3], 70))
        frac = min(1, km / self.km) if self.km else 0
        if frac > 0.01:
            d.rounded_rectangle([px, py, px + pw * frac, py + ph_], ph_ // 2, fill=C(th["accent"], 255))
        k = 1
        while k < self.km:
            tx = px + pw * k / self.km
            d.line([tx, py + 3, tx, py + ph_ - 3], fill=C(th["bg_top"], 200), width=3)
            k += 1
        # 세 상자
        bx0, by0 = 60, L["boxes_y"]
        bw = (W - 120 - 2 * 24) / 3
        if ph in ("pop", "final"):
            pace = fmt_pace(self.km, self.sec)
            lab_p = "평균 페이스"
        else:
            pace = fmt_pace(1, self.pace_at(s)) if s_disp > 0 else "-'--\""
            lab_p = "지금 페이스"
        vals = [("시간", fmt_time(sec)), (lab_p, pace), ("방향", dir_name(hd) if hd is not None else "-")]
        for i, (lab, val) in enumerate(vals):
            cx = bx0 + i * (bw + 24) + bw / 2
            text(d, (cx, by0 + 30), lab, L["box_label"], th["sub"], anchor="mt", weight=700)
            if i == 2 and hd is not None:
                # 방향 화살 + 글자
                vw = text_w(val, L["box_value"], 900)
                ax, ay = cx - vw / 2 - 12, by0 + 128
                a = math.radians(hd)
                r = 22
                tip = (ax + math.sin(a) * r, ay - math.cos(a) * r)
                bl = (ax + math.sin(a + 2.5) * r * 0.85, ay - math.cos(a + 2.5) * r * 0.85)
                br = (ax + math.sin(a - 2.5) * r * 0.85, ay - math.cos(a - 2.5) * r * 0.85)
                d.polygon([tip, bl, (ax, ay), br], fill=C(th["accent2"], 255))
                text(d, (cx + 18, by0 + 128), val, L["box_value"], th["text"], anchor="mm", weight=900)
            else:
                text(d, (cx, by0 + 128), val, L["box_value"], th["text"], anchor="mm", weight=900)


# ====================================================================
# 내보내기
# ====================================================================
def ffmpeg_bin():
    for c in (os.environ.get("FFMPEG"), "C:/ffmpeg/bin/ffmpeg.exe", shutil.which("ffmpeg")):
        if c and Path(c).is_file():
            return c
    raise MapError("ffmpeg 를 찾을 수 없습니다. C:\\ffmpeg\\bin\\ffmpeg.exe 가 있는지 확인하거나 환경변수 FFMPEG 로 위치를 알려 주세요.")


def write_mp4(job, out, seconds):
    L = LAYOUT["video"]
    W, H = L["size"]
    fps = L["fps"]
    cmd = [ffmpeg_bin(), "-y", "-loglevel", "error",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, H), "-r", str(fps), "-i", "-",
           "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
           "-map", "0:v", "-map", "1:a", "-shortest",
           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
           "-profile:v", "high", "-level", "4.1", "-vf", "scale=out_color_matrix=bt709:out_range=tv",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
           "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(out)]
    gen = job.video_frames(seconds)
    first = next(gen)  # 길이 검사 같은 오류는 ffmpeg를 띄우기 전에 난다
    part = Path(str(out) + ".part.mp4")  # 끝까지 성공해야 최종 이름으로 바꿈
    cmd[-1] = str(part)
    errf = tempfile.TemporaryFile()  # 오류 글은 파일로 받아 파이프가 차서 멈추는 일을 막음
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=errf)
    n, ok = 0, False
    try:
        for fr in itertools.chain([first], gen):
            p.stdin.write(fr.tobytes())
            n += 1
            if n % 60 == 0:
                say("    %d/%d 장면" % (n, int(round(seconds * fps))))
        p.stdin.close()
        ok = p.wait(timeout=300) == 0
    except BrokenPipeError:
        pass
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
        try:
            p.stdin.close()
        except OSError:
            pass
        errf.seek(0)
        err = errf.read().decode("utf-8", "replace")
        errf.close()
        if not ok:
            part.unlink(missing_ok=True)
    if not ok:
        raise MapError("영상 만들기에 실패했습니다(ffmpeg): %s" % err[-300:])
    os.replace(part, out)
    return n


def write_gif(mp4, out):
    G = LAYOUT["gif"]
    for width, fps, colors in ((G["width"], G["fps"], 128), (480, 10, 96), (420, 8, 64)):
        vf = ("fps=%d,scale=%d:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=%d:stats_mode=diff[p];"
              "[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle") % (fps, width, colors)
        r = subprocess.run([ffmpeg_bin(), "-y", "-loglevel", "error", "-i", str(mp4), "-vf", vf, "-loop", "0", str(out)],
                           capture_output=True)
        if r.returncode != 0:
            raise MapError("GIF 만들기에 실패했습니다: %s" % r.stderr.decode("utf-8", "replace")[-300:])
        mb = out.stat().st_size / 1e6
        if mb <= G["max_mb"]:
            return width, fps, mb
        say("    GIF %.1fMB → 더 작게 다시" % mb)
    say("  ! GIF를 가장 작게 만들어도 %.1fMB 로 상한(%dMB)을 넘습니다." % (mb, G["max_mb"]))
    return width, fps, mb


def probe(path):
    ffprobe = str(Path(ffmpeg_bin()).with_name("ffprobe" + Path(ffmpeg_bin()).suffix))
    r = subprocess.run([ffprobe, "-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate,pix_fmt:format=duration",
                        "-of", "json", str(path)], capture_output=True)
    return json.loads(r.stdout or b"{}")


def run(a):
    t0 = time.time()
    if not math.isfinite(a.seconds) or a.seconds < 8 or a.seconds > 12:
        raise MapError("--seconds 는 8~12 사이여야 합니다.")
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    say("[%s] 경로 읽기·캐릭터 준비" % out.name)
    job = Job(a)
    say("  경로 %.2fkm, %s, 지도 %s, 가림 앞뒤 %dm" % (job.route.total / 1000, fmt_time(job.sec), job.map_mode, a.hide_ends))
    res = {}
    for fmt in ("story", "feed"):
        p = out / ("%s.png" % fmt)
        job.render_final(fmt).convert("RGB").save(p, optimize=True)
        res[p.name] = p
    if not a.no_video:
        mp4 = out / "story.mp4"
        say("  영상 만드는 중(%d초)" % a.seconds)
        job.seconds = a.seconds
        write_mp4(job, mp4, a.seconds)
        res[mp4.name] = mp4
        if not a.no_gif:
            gif = out / "story.gif"
            write_gif(mp4, gif)
            res[gif.name] = gif
    for k, p in res.items():
        say("  → %s (%d KB)" % (p, p.stat().st_size // 1024))
    say("  걸린 시간 %.0f초" % (time.time() - t0))
    return res, job


# ====================================================================
# 견본 · 장면 모음
# ====================================================================
SAMPLES = [
    # 이름, 경로, 캐릭터, 테마, 지도, 영상?, 장소
    ("01-강변왕복5km-남성-게임", "강변왕복-5km.gpx", "02-남성30대", "game", "osm", True, "서울 · 여의도 한강공원", "러니"),
    ("02-공원순환3km-여성-밝은", "공원순환-3km.gpx", "01-여성20대", "light", "osm", True, "서울 · 올림픽공원", "달리는지수"),
    ("03-도심10km-남성-게임-격자", "도심-10km.gpx", "02-남성30대", "game", "none", True, "서울 · 청계천", "러니"),
    ("04-도심10km-여성-밝은", "도심-10km.csv", "01-여성20대", "light", "osm", False, "서울 · 종로", "달리는지수"),
    ("05-강변왕복5km-여성-밝은-격자", "강변왕복-5km.gpx", "01-여성20대", "light", "none", False, "서울 · 한강", "달리는지수"),
    ("06-공원순환3km-남성-게임-격자", "공원순환-3km.gpx", "02-남성30대", "game", "none", False, "서울 · 올림픽공원", "러니"),
]


def grab(mp4, t):
    r = subprocess.run([ffmpeg_bin(), "-loglevel", "error", "-ss", "%.2f" % t, "-i", str(mp4), "-frames:v", "1",
                        "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
    from io import BytesIO
    return Image.open(BytesIO(r.stdout)).convert("RGB")


def contact_sheet(mp4, out, title):
    times = [0.5, 2.0, 4.0, 6.5, 7.6, 9.8]
    tw, th_ = 360, 640
    W = tw * 3 + 40 * 4
    H = 120 + (th_ + 70) * 2 + 20
    sheet = Image.new("RGB", (W, H), (24, 22, 36))
    d = ImageDraw.Draw(sheet)
    text(d, (40, 70), title, 40, (255, 255, 255), anchor="ls", weight=900)
    for i, t in enumerate(times):
        im = grab(mp4, t).resize((tw, th_), Image.LANCZOS)
        x = 40 + (i % 3) * (tw + 40)
        y = 110 + (i // 3) * (th_ + 70)
        sheet.paste(im, (x, y))
        text(d, (x, y + th_ + 40), "%d. %.1f초" % (i + 1, t), 28, (200, 200, 220), anchor="ls", weight=700)
    sheet.save(out, optimize=True)


def make_samples(only=None):
    base = HERE / "견본"
    rdir = base / "경로"
    rows = []
    for name, rf, ch, theme, mp, vid, place, nick in SAMPLES:
        if only and only not in name:
            continue
        final_od = base / name
        od = base / (name + ".새로만드는중")  # 실패해도 이전 견본이 남게
        if od.exists():
            shutil.rmtree(od)
        a = build_parser().parse_args([
            "--route", str(rdir / rf), "--character", str(ROOT / ("art/견본세트/%s-b.png" % ch)),
            "--portrait", str(ROOT / ("art/견본세트/%s-c.png" % ch)), "--date", "2026-11-20", "--place", place,
            "--nickname", nick, "--theme", theme, "--map", mp, "--out", str(od)] + ([] if vid else ["--no-video"]))
        t0 = time.time()
        res, job = run(a)
        if final_od.exists():
            shutil.rmtree(final_od)
        od.rename(final_od)
        res = {k: final_od / v.name for k, v in res.items()}
        rows.append((name, job.map_mode, time.time() - t0, {k: v.stat().st_size for k, v in res.items()}))
    first = base / SAMPLES[0][0] / "story.mp4"
    if first.is_file():
        contact_sheet(first, base / "영상-장면-한눈에.png", "영상 장면 한눈에 — %s" % SAMPLES[0][0])
    say("\n견본 요약")
    for name, mode, sec, sizes in rows:
        say("  %s  지도=%s  %.0f초  %s" % (name, mode, sec, ", ".join("%s %dKB" % (k, v // 1024) for k, v in sizes.items())))


# ====================================================================
# 자체 점검
# ====================================================================
def selftest():
    import tempfile
    ok = [0, 0]

    def chk(name, cond, info=""):
        ok[0 if cond else 1] += 1
        say(("  통과  " if cond else "  실패  ") + name + (("  (" + info + ")") if info else ""))

    def err(name, fn, word):
        try:
            fn()
            chk(name, False, "오류가 나지 않음")
        except MapError as e:
            chk(name, word in str(e), str(e))

    say("자체 점검")
    # 1) 거리: 북쪽으로 1000m 직선, 반지름 500m 원
    lat0, lon0 = 37.5, 127.0
    dlat = math.degrees(1000 / R_EARTH)
    line = [(lat0 + dlat * i / 100, lon0, i * 3.0) for i in range(101)]
    r = Route(line)
    chk("직선 1000m 거리", abs(r.total - 1000) < 1, "%.2fm" % r.total)
    circ = []
    for i in range(721):
        a = 2 * math.pi * i / 720
        circ.append((lat0 + math.degrees(500 * math.cos(a) / R_EARTH),
                     lon0 + math.degrees(500 * math.sin(a) / (R_EARTH * math.cos(math.radians(lat0)))), i))
    r2 = Route(circ)
    chk("원 둘레 3141.6m", abs(r2.total - 2 * math.pi * 500) < 3, "%.1fm" % r2.total)
    # 견본 경로 길이
    for f, want in (("강변왕복-5km.gpx", 5.0), ("공원순환-3km.gpx", 3.0), ("도심-10km.gpx", 10.0)):
        p = HERE / "견본" / "경로" / f
        if p.is_file():
            rr = Route.load(p)
            chk("견본 경로 %s ≈ %.0fkm" % (f, want), abs(rr.total / 1000 - want) < 0.15, "%.3fkm, %s" % (rr.total / 1000, fmt_time(rr.elapsed())))
    pg, pc = HERE / "견본/경로/도심-10km.gpx", HERE / "견본/경로/도심-10km.csv"
    if pg.is_file() and pc.is_file():
        a, b = Route.load(pg), Route.load(pc)
        chk("GPX와 CSV가 같은 거리·시간", abs(a.total - b.total) < 2 and abs(a.elapsed() - b.elapsed()) < 2)
    # 2) 페이스·시간
    chk("페이스 5km 30:00 → 6'00\"", fmt_pace(5, 1800) == "6'00\"")
    chk("페이스 10km 57:30 → 5'45\"", fmt_pace(10, 3450) == "5'45\"")
    chk("시간 표기 1:02:15", fmt_time(3735) == "1:02:15")
    chk("방향 45도 → 북동, 260도 → 서", dir_name(45) == "북동" and dir_name(260) == "서")
    chk("방향 계산(북쪽 직선)", dir_name(r.heading(500)) == "북")
    # 3) 가리기
    s0, s1 = r.visible(200)
    vis = r.path(s0, s1)
    vlen = float(np.hypot(*np.diff(vis, axis=0).T).sum())
    chk("가리기 200m → 보이는 길 600m", abs(vlen - 600) < 2, "%.1fm" % vlen)
    chk("가리기: 보이는 첫 점이 출발점에서 200m", abs(math.hypot(*(vis[0] - [r.x[0], r.y[0]])) - 200) < 2)
    err("가리기가 경로보다 길면 오류", lambda: r.visible(480), "너무 짧")
    # 4) 잘못된 입력
    tmp = Path(tempfile.mkdtemp(prefix="runee-mm-"))
    try:
        (tmp / "bad.csv").write_text("위도,경도,초\n37.5,abc,0\n", encoding="utf-8")
        (tmp / "one.csv").write_text("37.5,127.0,0\n", encoding="utf-8")
        (tmp / "back.csv").write_text("37.5,127.0,10\n37.51,127.0,5\n", encoding="utf-8")
        (tmp / "swap.csv").write_text("127.0,37.5,0\n127.01,37.5,5\n", encoding="utf-8")
        (tmp / "bad.gpx").write_text("<gpx><trk><trkseg><trkpt lat=", encoding="utf-8")
        (tmp / "x.kml").write_text("x", encoding="utf-8")
        err("없는 경로 파일", lambda: Route.load(tmp / "없음.gpx"), "찾을 수 없습니다")
        err("CSV 숫자 아님", lambda: Route.load(tmp / "bad.csv"), "숫자가 아닙니다")
        err("점 1개", lambda: Route.load(tmp / "one.csv"), "적어도 2개")
        err("시간 역행", lambda: Route.load(tmp / "back.csv"), "거꾸로")
        err("위도·경도 뒤바뀜", lambda: Route.load(tmp / "swap.csv"), "순서")
        err("깨진 GPX", lambda: Route.load(tmp / "bad.gpx"), "형식이 깨짐")
        err("지원 안 하는 형식", lambda: Route.load(tmp / "x.kml"), ".gpx 또는 .csv")
        err("날짜 형식", lambda: fmt_date("11월20일"), "날짜 형식")
        err("없는 날짜", lambda: fmt_date("2026-02-30"), "없는 날짜")
        err("시간 형식", lambda: parse_time("31분"), "시간 형식")
        err("없는 테마", lambda: load_theme("보라"), "없습니다")
        err("NaN 좌표", lambda: Route([(37.5, float("nan"), 0), (37.51, 127.0, 5)]), "NaN")
        err("거리 inf", lambda: parse_distance("inf"), "숫자여야")
        # 여러 구간: 구간 사이 1km 직선은 거리에 넣지 않음
        (tmp / "seg.gpx").write_text(
            '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>'
            '<trkpt lat="37.5000" lon="127.0"/><trkpt lat="37.5009" lon="127.0"/></trkseg><trkseg>'
            '<trkpt lat="37.5099" lon="127.0"/><trkpt lat="37.5108" lon="127.0"/></trkseg></trk></gpx>', encoding="utf-8")
        rs = Route.load(tmp / "seg.gpx")
        chk("여러 구간: 구간 사이 거리 제외(약 200m)", abs(rs.total - 200) < 3, "%.0fm" % rs.total)
        # GPS 튐: 한 점이 3km 떨어져도 버림
        jp = [(lat0 + dlat * i / 100, lon0, i * 3.0) for i in range(101)]
        jp[50] = (jp[50][0] + 0.027, lon0, jp[50][2])
        rj = Route(jp)
        chk("GPS 튐 한 점 버림", rj.dropped == 1 and abs(rj.total - 1000) < 15, "%d점, %.0fm" % (rj.dropped, rj.total))
        # 일부 시간 누락: 메워서 계산
        mp = [(lat0 + dlat * i / 100, lon0, (i * 3.0 if i % 4 else None)) for i in range(101)]
        mp[0] = (lat0, lon0, 0.0)
        mp[-1] = (lat0 + dlat, lon0, 300.0)
        chk("일부 시간 누락을 메움", abs(Route(mp).elapsed() - 300) < 1)
        # 아주 긴 직선(45km)도 격자·축척이 나옴
        long = Route([(lat0, lon0 + math.degrees(45000 / (R_EARTH * math.cos(math.radians(lat0)))) * i / 50, i * 60.0) for i in range(51)])
        try:
            MiniMap(long, 960, 960, load_theme("game"), 70, 0, long.visible(200)).overlay()
            chk("45km 직선 지도 그리기", True)
        except Exception as e:
            chk("45km 직선 지도 그리기", False, repr(e))
        # 5) 실제로 만들어 보기(짧게)
        route = HERE / "견본/경로/공원순환-3km.gpx"
        chf = ROOT / "art/견본세트/02-남성30대-b.png"
        if route.is_file() and chf.is_file():
            a = build_parser().parse_args(["--route", str(route), "--character", str(chf), "--date", "2026-11-20",
                                           "--nickname", "점검", "--out", str(tmp / "out"), "--seconds", "8"])
            res, job = run(a)
            with Image.open(res["story.png"]) as im1, Image.open(res["feed.png"]) as im2:
                chk("story.png 1080x1920", im1.size == (1080, 1920))
                chk("feed.png 1080x1350", im2.size == (1080, 1350))
            pr = probe(res["story.mp4"])
            v = [s for s in pr.get("streams", []) if s.get("codec_name") == "h264"]
            dur = float(pr.get("format", {}).get("duration", 0))
            chk("mp4: H.264 1080x1920 30fps yuv420p", bool(v) and v[0]["width"] == 1080 and v[0]["height"] == 1920
                and v[0]["r_frame_rate"] == "30/1" and v[0]["pix_fmt"] == "yuv420p", json.dumps(v[0] if v else {}))
            chk("mp4 길이 8~12초", 7.9 <= dur <= 12.1, "%.2f초" % dur)
            with Image.open(res["story.gif"]) as g:  # 닫아야 임시 폴더가 지워짐
                gw, gh = g.size
            mb = res["story.gif"].stat().st_size / 1e6
            chk("gif 가로 540 안팎·10MB 아래", 400 <= gw <= 560 and mb < 10, "%dx%d, %.1fMB" % (gw, gh, mb))
            # 캐릭터가 길 위에 있는지: 진행 중 여러 지점에서 발 위치 = 경로 위 점
            mm = job.map_for(LAYOUT["video"]["map"], LAYOUT["video"]["map_margin"])
            dmax = 0
            for s in np.linspace(mm.s0, mm.s1, 50):
                pxy = mm.pos(s)
                dmax = max(dmax, float(np.min(np.hypot(*(mm.vis - pxy).T))))
            chk("캐릭터 발 위치가 보이는 길 위(3px 안)", dmax < 3, "%.2fpx" % dmax)
        else:
            chk("견본 경로·캐릭터 그림 있음", False)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    say("\n결과: 통과 %d, 실패 %d" % tuple(ok))
    return ok[1] == 0


# ====================================================================
def build_parser():
    p = argparse.ArgumentParser(description="runee 미니맵 달리기 인증 시제품")
    p.add_argument("--route", help="경로 파일(.gpx 또는 위도,경도,초 .csv)")
    p.add_argument("--character", help="달리는 자세의 캐릭터 그림(오른쪽을 보고 달리는 그림)")
    p.add_argument("--portrait", help="결과 화면용 캐릭터 그림(없으면 --character 사용)")
    p.add_argument("--date", help="날짜(예 2026-11-20)")
    p.add_argument("--place", default="", help="장소 이름(선택)")
    p.add_argument("--nickname", default="", help="닉네임(선택)")
    p.add_argument("--distance", help="거리 직접 입력(km, 선택)")
    p.add_argument("--time", help="시간 직접 입력(mm:ss 또는 h:mm:ss, 선택)")
    p.add_argument("--theme", default="game", help="game(어두운 게임풍, 기본) / light(밝은 풍) / 템플릿 json 경로")
    p.add_argument("--layout", help="배치 템플릿 json(기본 templates/layout.json)")
    p.add_argument("--map", default="none", help="none(격자, 기본) / osm(오픈스트리트맵 자료로 직접 그림)")
    p.add_argument("--hide-ends", type=int, default=200, help="출발·도착에서 그리지 않을 거리(m). 기본 200, 0이면 다 그림")
    p.add_argument("--seconds", type=float, default=10, help="영상 길이(8~12초, 기본 10)")
    p.add_argument("--out", default="out", help="결과 폴더")
    p.add_argument("--no-video", action="store_true", help="그림만 만들기")
    p.add_argument("--no-gif", action="store_true", help="GIF 빼기")
    p.add_argument("--selftest", action="store_true", help="자체 점검")
    p.add_argument("--make-samples", nargs="?", const="", default=None, help="견본 다시 만들기(이름 일부를 주면 그것만)")
    return p


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    a = build_parser().parse_args()
    try:
        if a.selftest:
            sys.exit(0 if selftest() else 1)
        if a.make_samples is not None:
            make_samples(a.make_samples or None)
            return
        miss = [n for n in ("route", "character", "date") if not getattr(a, n)]
        if miss:
            raise MapError("꼭 넣어야 하는 값이 빠졌습니다: " + ", ".join("--" + m for m in miss))
        run(a)
    except MapError as e:
        say("오류: %s" % e)
        sys.exit(2)
    except UnicodeDecodeError as e:
        say("오류: 파일을 UTF-8 글자로 읽을 수 없습니다(CSV는 'CSV UTF-8'로 저장): %s" % e)
        sys.exit(2)
    except (OSError, Image.UnidentifiedImageError) as e:
        say("오류: 파일을 읽거나 쓸 수 없습니다: %s" % e)
        sys.exit(2)


if __name__ == "__main__":
    main()
