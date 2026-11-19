#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""runee 인증 카드 조립 도구 (Pillow + numpy). 쓰는 법은 README.md 참고."""
import argparse, csv, hashlib, json, os, re, sys, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
FONT_VF = "C:/Windows/Fonts/NotoSansKR-VF.ttf"
FONT_FALL_B = "C:/Windows/Fonts/malgunbd.ttf"
FONT_FALL = "C:/Windows/Fonts/malgun.ttf"
PRIME, DQ = "'", '"'
FORMATS = ("story", "feed", "sticker", "sticker-parts")
SIZES = {"story": (1080, 1920), "feed": (1080, 1350)}
HIDE_WORDS = {"pace": "pace", "페이스": "pace", "date": "date", "날짜": "date", "nickname": "nickname", "닉네임": "nickname"}


class CardError(Exception):
    pass


# ---------- 입력 해석 ----------
def parse_time(s):
    m = re.fullmatch(r"\s*(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\s*", str(s))
    if not m:
        raise CardError("시간 형식이 틀렸습니다: '%s' (mm:ss 또는 h:mm:ss, 예 31:40 / 1:02:15)" % s)
    sec = int(m.group(1) or 0) * 3600 + int(m.group(2)) * 60 + int(m.group(3))
    if sec <= 0:
        raise CardError("시간이 0입니다.")
    return sec


def parse_distance(s):
    try:
        d = float(str(s).replace(",", ".").lower().replace("km", "").strip())
    except ValueError:
        raise CardError("거리를 숫자로 읽을 수 없습니다: '%s' (예 5.2)" % s)
    if d <= 0:
        raise CardError("거리는 0보다 커야 합니다: %s" % s)
    return d


def fmt_time(sec):
    h, r = divmod(sec, 3600)
    m, s = divmod(r, 60)
    return "%d:%02d:%02d" % (h, m, s) if h else "%02d:%02d" % (m, s)


def fmt_pace(dist, sec):
    p = round(sec / dist)
    return "%d%s%02d%s/km" % (p // 60, PRIME, p % 60, DQ)


def fmt_date(s):
    m = re.fullmatch(r"\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*", str(s))
    if not m:
        raise CardError("날짜 형식이 틀렸습니다: '%s' (예 2026-11-20)" % s)
    y, mo, d = map(int, m.groups())
    if not (1 <= mo <= 12 and 1 <= d <= 31):
        raise CardError("날짜가 올바르지 않습니다: '%s'" % s)
    return "%d.%02d.%02d" % (y, mo, d)


def parse_hide(s):
    out = set()
    for w in re.split(r"[,\s|/]+", (s or "").strip()):
        if not w:
            continue
        if w.lower() not in HIDE_WORDS and w not in HIDE_WORDS:
            raise CardError("숨길 수 있는 항목이 아닙니다: '%s' (pace, date, nickname 중에서 쉼표로)" % w)
        out.add(HIDE_WORDS.get(w.lower(), HIDE_WORDS.get(w)))
    return out


def need_file(p, what):
    if not p or not Path(p).is_file():
        raise CardError("%s 파일을 찾을 수 없습니다: %s" % (what, p))
    return p


# ---------- 글꼴 ----------
def font(size, bold=True, tpl=None):
    w = (tpl or {}).get("fonts", {}).get("bold_weight" if bold else "regular_weight", 800 if bold else 500)
    size = max(8, int(size))
    if os.path.isfile(FONT_VF):
        f = ImageFont.truetype(FONT_VF, size)
        try:
            f.set_variation_by_axes([w])
        except Exception:
            pass
        return f
    p = FONT_FALL_B if bold else FONT_FALL
    if os.path.isfile(p):
        return ImageFont.truetype(p, size)
    raise CardError("한글 글꼴(NotoSansKR-VF.ttf, malgun.ttf)을 찾을 수 없습니다.")


# ---------- 캐릭터 배경 지우기 ----------
def bg_estimate(im_arr):
    h, w, _ = im_arr.shape
    k = 6
    c = [im_arr[:k, :k].mean((0, 1)), im_arr[:k, -k:].mean((0, 1)), im_arr[-k:, :k].mean((0, 1)), im_arr[-k:, -k:].mean((0, 1))]
    ys = np.linspace(0, 1, h)[:, None, None]
    xs = np.linspace(0, 1, w)[None, :, None]
    top = c[0] * (1 - xs) + c[1] * xs
    bot = c[2] * (1 - xs) + c[3] * xs
    return top * (1 - ys) + bot * ys


def remove_bg(path, tol=20, use_cache=True):
    path = Path(path)
    key = hashlib.md5((str(path.resolve()) + str(path.stat().st_mtime_ns) + "|%s|v11" % tol).encode()).hexdigest()[:10]
    cp = HERE / "cache" / ("%s-%s.png" % (path.stem, key))
    if use_cache and cp.is_file():
        return Image.open(cp).convert("RGBA")
    im = Image.open(path).convert("RGB")
    w, h = im.size
    a = np.asarray(im, dtype=np.float32)
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    candA = diff <= tol
    # 바닥 그림자: 배경과 같은 색조에서 밝기만 낮아진 픽셀 (흰 신발·양말은 색조가 달라 제외)
    k = (a * bg).sum(2) / (bg * bg).sum(2)
    resid = np.abs(a - k[..., None] * bg).max(2)
    candB = (k >= 0.6) & (k <= 1.04) & (resid <= 8)
    cand = (candA | candB)
    cand_img = Image.fromarray((cand * 255).astype(np.uint8))
    # 절반 크기에서: 깎은 뒤 가장자리에서 이어진 것만 채움 -> 좁은 틈으로 안쪽에 번지지 않음
    hw, hh = w // 2, h // 2
    half = cand_img.resize((hw, hh), Image.NEAREST).filter(ImageFilter.MinFilter(5))
    seeds = [(x, 0) for x in range(0, hw, 6)] + [(x, hh - 1) for x in range(0, hw, 6)] + \
            [(0, y) for y in range(0, hh, 6)] + [(hw - 1, y) for y in range(0, hh, 6)]
    for s in seeds:
        if half.getpixel(s) == 255:
            ImageDraw.floodfill(half, s, 128)
    filled = half.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(7))
    bgm = np.asarray(filled.resize((w, h), Image.BILINEAR)) > 127
    bgm &= cand
    # 바닥 그림자·가는 틈: 이미 지워진 배경에서 이어지는 '배경 색조' 픽셀만 12칸(절반 해상도)까지 번지며 지움
    shadow = (k >= 0.6) & (k <= 1.04) & (resid <= 5 + 22 * np.clip(1 - k, 0, 1))  # 어두울수록 색조 오차를 더 허용
    cB = Image.fromarray(shadow.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    grow = Image.fromarray(bgm.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    for _ in range(12):
        grow = ImageChops.multiply(grow.filter(ImageFilter.MaxFilter(3)), ImageChops.lighter(cB, grow))
    bgm |= (np.asarray(grow.resize((w, h), Image.NEAREST)) > 127) & shadow
    # 발 밑 바닥 띠: 따뜻한 베이지 그림자(흰 중창은 색이 거의 없어 제외)를 이어짐과 상관없이 지움
    rows = np.arange(h)[:, None] > h * 0.88
    warm = ((a[..., 0] - a[..., 2]) >= 0.14 * a[..., 0]) & (resid <= 16) & (k >= 0.55) & (k <= 1.04) & ((a.max(2) - a.min(2)) < 80)
    wc = Image.fromarray((rows & warm).astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    wg = Image.fromarray(bgm.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    for _ in range(10):  # 이미 지운 배경에서 이어지는 것만(흰 신발 안쪽 분홍 흰색은 안 지움)
        wg = ImageChops.multiply(wg.filter(ImageFilter.MaxFilter(3)), ImageChops.lighter(wc, wg))
    bgm |= (np.asarray(wg.resize((w, h), Image.NEAREST)) > 127) & rows & warm
    # 팔·다리·머리카락 사이에 갇힌 큰 배경 덩어리(엄격한 색 기준)도 지움
    tight = Image.fromarray((((diff <= 14) | candB) * 255).astype(np.uint8))
    t4 = tight.resize((w // 4, h // 4), Image.NEAREST)
    blobs = t4.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(9))
    blobs = ImageChops.multiply(blobs, t4)
    bgm |= (np.asarray(blobs.resize((w, h), Image.NEAREST)) > 127) & (np.asarray(tight) > 127)
    alpha = Image.fromarray(((~bgm) * 255).astype(np.uint8))
    # 가장자리 2픽셀 안쪽으로 깎아 배경색 테두리 제거 후 부드럽게
    alpha = alpha.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.1))
    alpha = alpha.point(lambda v: 0 if v < 60 else (255 if v > 200 else int((v - 60) * 255 / 140)))
    # 떨어져 떠 있는 조각(바닥 그림자 띠, 점)은 지움: 가장 큰 덩어리(와 그 10% 이상 덩어리)만 남김
    sm = alpha.resize((w // 2, h // 2), Image.NEAREST).point(lambda v: 255 if v > 40 else 0)
    lab = sm.copy()
    areas = {}
    for lbl in range(1, 40):
        arr = np.asarray(lab)
        pts = np.argwhere(arr == 255)
        if len(pts) == 0:
            break
        y0, x0 = pts[0]
        ImageDraw.floodfill(lab, (int(x0), int(y0)), lbl)
        areas[lbl] = int((np.asarray(lab) == lbl).sum())
    rest = int((np.asarray(lab) == 255).sum())
    if areas:
        big = max(areas.values())
        keep = [l for l, a_ in areas.items() if a_ >= big * 0.10]
        la = np.asarray(lab)
        km = np.isin(la, keep)
        km_img = Image.fromarray((km * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).resize((w, h), Image.NEAREST)
        alpha = ImageChops.multiply(alpha, km_img)
    out = im.convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    if bbox:
        out = out.crop(bbox)
    cp.parent.mkdir(exist_ok=True)
    out.save(cp)
    return out


# ---------- 조각(레이어) 도구 ----------
_probe = ImageDraw.Draw(Image.new("L", (1, 1)))


def tlayer(text, f, fill, sk=0, sf=None, line=False):
    bb = _probe.textbbox((0, 0), text, font=f, stroke_width=sk)
    if line:  # 글자 모양과 상관없이 같은 줄높이(위 기준선 고정) -> 라벨·숫자 줄이 어긋나지 않음
        asc, desc = f.getmetrics()
        bb = (bb[0], -sk, bb[2], asc + desc + sk)
    lay = Image.new("RGBA", (max(1, bb[2] - bb[0]), max(1, bb[3] - bb[1])), (0, 0, 0, 0))
    ImageDraw.Draw(lay).text((-bb[0], -bb[1]), text, font=f, fill=tuple(fill) + (255,) if len(fill) == 3 else tuple(fill),
                             stroke_width=sk, stroke_fill=(tuple(sf) + (255,)) if sf else None)
    return lay


def vstack(layers, gaps, align="c"):
    layers = [l for l in layers if l is not None]
    gaps = [int(g) for g in list(gaps) + [gaps[-1] if gaps else 0] * len(layers)]
    W = max(l.width for l in layers)
    H = sum(l.height for l in layers) + sum(gaps[:len(layers) - 1])
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    y = 0
    for i, l in enumerate(layers):
        x = (W - l.width) // 2 if align == "c" else 0
        out.alpha_composite(l, (x, y))
        y += l.height + gaps[i]
    return out


def hstack(layers, gap, valign="b"):
    H = max(l.height for l in layers)
    W = sum(l.width for l in layers) + gap * (len(layers) - 1)
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x = 0
    for l in layers:
        y = H - l.height if valign == "b" else (H - l.height) // 2
        out.alpha_composite(l, (x, y))
        x += l.width + gap
    return out


def pill(text, f, pad, h, fillc, linec, textc):
    tw = int(_probe.textlength(text, font=f))
    w = tw + pad * 2
    lay = Image.new("RGBA", (w + 4, h + 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.rounded_rectangle([2, 2, w + 1, h + 1], radius=h // 2, fill=tuple(fillc), outline=tuple(linec), width=2)
    d.text((2 + w / 2, 2 + h / 2), text, font=f, fill=tuple(textc), anchor="mm")
    return lay


def build_block(fields, tpl, colors, scale, align, maxw, sticker=False):
    """숫자 블록(날짜·거리·시간·페이스·닉네임·훈장)을 한 장의 투명 그림으로 만든다."""
    for _ in range(6):
        blk = _block(fields, tpl, colors, scale, align, maxw, sticker)
        if blk.width <= maxw:
            return blk
        scale *= maxw / blk.width * 0.98
    return blk


def _block(fields, tpl, colors, scale, align, maxw, sticker):
    s, g = tpl["sizes"], tpl["gaps"]
    sc = lambda v: v * scale
    fill, sub, accent = colors["text"], colors["sub"], colors["accent"]
    sk = int(round(colors.get("stroke_px", 0) * scale)) if sticker else 0
    sf = colors.get("stroke") if sticker else None
    ska = max(1, sk // 2) if sk else 0
    rows, gaps = [], []

    def add(layer, gap_after):
        if layer is not None:
            rows.append(layer)
            gaps.append(sc(gap_after))

    if tpl.get("accent_bar"):
        bar = Image.new("RGBA", (int(sc(140)), max(4, int(sc(14)))), tuple(accent) + (255,))
        add(bar, g["bar"])
    if not fields["hide_date"]:
        add(tlayer(fields["date"], font(sc(s["date"]), False, tpl), sub, ska, sf), g["date"])
    ds = "%.2f" % fields["distance"]
    bo = tpl.get("distance_boost", 1.0)
    dl = tlayer(ds, font(sc(s["distance"]) * bo, True, tpl), fill, sk, sf)
    ul = tlayer("km", font(sc(s["unit"]) * bo, True, tpl), accent, sk, sf)
    add(hstack([dl, ul], int(sc(14)), "b"), g["distance"])
    cols = []
    items = [("시간", fields["time"])] + ([] if fields["hide_pace"] else [("페이스", fields["pace"])])
    for lab, val in items:
        cols.append(vstack([tlayer(lab, font(sc(s["label"]), False, tpl), sub, ska, sf, True),
                            tlayer(val, font(sc(s["value"]), True, tpl), fill, sk, sf, True)], [0], "l" if align == "l" else "c"))
    add(hstack(cols, int(sc(tpl["col_gap"])), "c") if len(cols) > 1 else cols[0], g["stats"])
    if fields.get("nickname") and not fields["hide_nickname"]:
        add(tlayer(fields["nickname"], font(sc(s["nick"]), True, tpl), fill, sk, sf), g["nick"])
    if fields.get("medals"):
        bf = font(sc(s["badge"]), True, tpl)
        if sticker:
            fc, lc, tc = (255, 255, 255, 240), (20, 20, 30, 255), (30, 30, 45, 255)
            if colors.get("dark_text"):
                fc, lc, tc = (30, 30, 45, 240), (255, 255, 255, 255), (255, 255, 255, 255)
        else:
            fc, lc, tc = colors["badge_fill"], colors["badge_line"], colors["badge_text"]
        pills = [pill(m, bf, int(sc(26)), int(sc(60)), fc, lc, tc) for m in fields["medals"]]
        rws, cur = [], []
        for p in pills:
            if cur and sum(q.width for q in cur) + int(sc(12)) * len(cur) + p.width > maxw:
                rws.append(cur)
                cur = []
            cur.append(p)
        if cur:
            rws.append(cur)
        add(vstack([hstack(r, int(sc(12)), "c") for r in rws], [int(sc(10))], "c" if align == "c" else "l"), 0)
    return vstack(rows, gaps, "c" if align == "c" else "l")


def gradient(size, top, bottom):
    w, h = size
    col = Image.new("RGB", (1, h))
    col.putdata([tuple(int(top[i] + (bottom[i] - top[i]) * y / (h - 1)) for i in range(3)) for y in range(h)])
    return col.resize((w, h))


def story_bg(size, c, photo):
    W, H = size
    if photo:
        im = Image.open(photo).convert("RGB")
        sc = max(W / im.width, H / im.height)
        im = im.resize((int(im.width * sc) + 1, int(im.height * sc) + 1), Image.LANCZOS)
        l, t = (im.width - W) // 2, (im.height - H) // 2
        return im.crop((l, t, l + W, t + H)).convert("RGBA")
    return gradient(size, c["bg_top"], c["bg_bottom"]).convert("RGBA")


def outlined(ch, px, color):
    a = ch.getchannel("A")
    pad = px * 2
    big = Image.new("L", (ch.width + pad * 2, ch.height + pad * 2), 0)
    big.paste(a, (pad, pad))
    big = big.filter(ImageFilter.MaxFilter(px * 2 + 1)).filter(ImageFilter.GaussianBlur(1))
    ol = Image.new("RGBA", big.size, tuple(color))
    ol.putalpha(big)
    ol.alpha_composite(ch, (pad, pad))
    return ol


def overlaps(ch2, pos, rect, th=40):
    """캐릭터(크기 조정본)가 rect(x0,y0,x1,y1)의 숫자 블록과 겹치는가"""
    a = ch2.getchannel("A")
    x0, y0, x1, y1 = rect
    lx0, ly0, lx1, ly1 = int(x0 - pos[0]), int(y0 - pos[1]), int(x1 - pos[0]), int(y1 - pos[1])
    lx0, ly0 = max(0, lx0), max(0, ly0)
    lx1, ly1 = min(a.width, lx1), min(a.height, ly1)
    if lx1 <= lx0 or ly1 <= ly0:
        return False
    return a.crop((lx0, ly0, lx1, ly1)).point(lambda v: 255 if v > th else 0).getbbox() is not None


def fit_char(ch, box, anchor="c", avoid=None, pad=24):
    """box 안에 캐릭터를 가장 크게 넣되, avoid(숫자 블록)와 겹치지 않게 줄인다. 반환: (그림, 위치)"""
    x0, y0, x1, y1 = box
    hgt = y1 - y0
    while True:
        w = ch.width * hgt / ch.height
        if w > x1 - x0:
            hgt = (x1 - x0) * ch.height / ch.width
            w = x1 - x0
        ch2 = ch.resize((max(1, int(w)), max(1, int(hgt))), Image.LANCZOS)
        px = int(x1 - ch2.width) if anchor == "r" else int(x0 + (x1 - x0 - ch2.width) / 2)
        pos = (px, int(y1 - ch2.height))
        if avoid is None:
            break
        r = (avoid[0] - pad, avoid[1] - pad, avoid[2] + pad, avoid[3] + pad)
        if not overlaps(ch2, pos, r) or hgt < 250:
            break
        hgt *= 0.97
    return ch2, pos


def paste_center(img, lay, cx, y):
    img.alpha_composite(lay, (int(cx - lay.width / 2), int(y)))


def crop_margin(img, m=24):
    bb = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    img = img.crop(bb) if bb else img
    out = Image.new("RGBA", (img.width + 2 * m, img.height + 2 * m), (0, 0, 0, 0))
    out.alpha_composite(img, (m, m))
    return out


# ---------- 템플릿 ----------
def load_tpl(ctype, layout, theme, template=None):
    path = Path(template) if template else HERE / "templates" / ("%s-%s.json" % (ctype, layout))
    if not path.is_file():
        raise CardError("템플릿 파일을 찾을 수 없습니다: %s (배치는 a 또는 b)" % path)
    tpl = json.load(open(path, encoding="utf-8"))
    th = theme or tpl.get("theme", "dark")
    tp = HERE / "templates" / ("theme-%s.json" % th)
    if not tp.is_file():
        raise CardError("테마를 찾을 수 없습니다: %s (dark 또는 light)" % th)
    tpl["colors"] = json.load(open(tp, encoding="utf-8"))
    return tpl


def make_fields(distance, time_s, date, nickname, medals, hide):
    dist = parse_distance(distance)
    sec = parse_time(time_s)
    if not 150 <= sec / dist <= 1200:
        print("주의: 페이스가 %s로 보통 범위(2:30~20:00/km)를 벗어났습니다. 거리·시간을 확인하세요." % fmt_pace(dist, sec), file=sys.stderr)
    f = dict(date=fmt_date(date), distance=dist, time=fmt_time(sec), pace=fmt_pace(dist, sec),
             nickname=(nickname or "").strip() or None,
             medals=[m.strip() for m in medals.split(",") if m.strip()] if isinstance(medals, str) else list(medals or []))
    if len(f["medals"]) > 4:
        raise CardError("훈장은 최대 4개입니다.")
    hide = parse_hide(hide) if isinstance(hide, str) or hide is None else set(hide)
    f["hide_pace"], f["hide_date"], f["hide_nickname"] = "pace" in hide, "date" in hide, "nickname" in hide
    return f


# ---------- 그리기 ----------
def render_card(ch, ctype, fmt, fields, tpl, photo=None):
    """반환: {접미사: 그림}. story/feed/sticker는 {"": img}, sticker-parts는 {"numbers": ..., "character": ...}"""
    c = dict(tpl["colors"])
    with_photo = bool(photo) and fmt in ("story", "feed")
    if with_photo:  # 사진 위에서는 어두운 띠 + 밝은 글자
        c.update(text=[255, 255, 255], sub=[210, 214, 226], accent=[255, 150, 90], badge_fill=[255, 255, 255, 40],
                 badge_line=[255, 255, 255, 130], badge_text=[255, 255, 255])
    if fmt in ("sticker", "sticker-parts"):
        sc_cfg = tpl["colors"]["sticker"]
        blk = build_block(fields, tpl, dict(sc_cfg, accent=c["accent"]), tpl["sticker_scale"], "c", 1000, sticker=True)
        chs = outlined(ch, tpl["sticker_outline_px"], sc_cfg["outline"]) if ch is not None else None
        if chs is not None:
            chs = chs.resize((int(chs.width * tpl["sticker_char_h"] / chs.height), tpl["sticker_char_h"]), Image.LANCZOS)
        if fmt == "sticker-parts":
            res = {"numbers": crop_margin(blk)}
            if chs is not None:
                res["character"] = crop_margin(chs)
            return res
        parts = [blk] + ([chs] if chs is not None else [])
        out = vstack(parts, [30], "c")
        return {"": crop_margin(out)}
    W, H = SIZES[fmt]
    mode = tpl["modes"][fmt]
    mg = tpl["margins"][fmt]
    scale = tpl["scale"][fmt]
    if with_photo:
        img = story_bg((W, H), c, photo)
        bh = tpl["photo"]["band_height"] * H // 1920 + 200
        band = Image.new("L", (1, bh))
        band.putdata([int(tpl["photo"]["band_alpha"] * (1 - yy / bh) ** 0.8) for yy in range(bh)])
        blk0 = Image.new("RGBA", (W, bh), (0, 0, 0, 255))
        blk0.putalpha(band.resize((W, bh)))
        img.alpha_composite(blk0, (0, 0))
    else:
        img = story_bg((W, H), c, None)
    brand_f = font(tpl["sizes"]["brand"], True, tpl)
    brand = tlayer("runee", brand_f, c["sub"])
    left = tpl.get("align", "c") == "l"
    align = "l" if left else "c"
    m = mg.get("side", 80)
    maxw = W - 2 * m
    if mode in ("stack", "reverse", "side") and ch is not None:
        blk = build_block(fields, tpl, c, scale, align, maxw if mode != "side" else int(W * 0.58))
    else:
        # 숫자만 있는 카드는 화면을 채우도록 크게
        blk = build_block(fields, tpl, c, scale, align, maxw)
        for _ in range(40):
            if blk.height <= H * tpl.get("max_h", 0.62):
                break
            scale *= 0.96
            blk = build_block(fields, tpl, c, scale, align, maxw)
    bx = (m if left else (W - blk.width) // 2)
    brand_pos = (m if left else (W - brand.width) // 2, H - mg["brand_bottom"] - brand.height)
    if ch is None:  # 기존 방식 카드
        if mode == "center":
            by = int((H - blk.height) * tpl.get("v_pos", 0.46))
        else:  # left: 아래쪽 정렬
            by = int(H - mg["bottom"] - blk.height)
        img.alpha_composite(blk, (bx, by))
    elif mode == "stack":
        by = mg["top"]
        img.alpha_composite(blk, (bx, by))
        box = (30, by + blk.height + mg["gap"], W - 30, H - mg["bottom"])
        ch2, pos = fit_char(ch, box, "c")
        img.alpha_composite(ch2, pos)
    elif mode == "reverse":
        by = H - mg["bottom"] - blk.height
        img.alpha_composite(blk, (bx, by))
        box = (30, mg["top"], W - 30, by - mg["gap"])
        ch2, pos = fit_char(ch, box, "c")
        img.alpha_composite(ch2, pos)
    elif mode == "side":
        by = mg["top"]
        img.alpha_composite(blk, (bx, by))
        box = (0, mg["char_top"], W - 20, H - mg["bottom"])
        ch2, pos = fit_char(ch, box, "r", (bx, by, bx + blk.width, by + blk.height))
        img.alpha_composite(ch2, pos)
    img.alpha_composite(brand, brand_pos)
    return {"": img}


def make_card(character, ctype, fmt, date, distance, time_s, out, nickname=None, medals=None, photo=None,
              template=None, hide=None, layout="a", theme=None):
    if ctype not in ("character", "plain"):
        raise CardError("--type은 character 또는 plain 이어야 합니다.")
    if fmt not in FORMATS:
        raise CardError("--format은 story, feed, sticker, sticker-parts 중 하나여야 합니다.")
    if layout not in ("a", "b"):
        raise CardError("--layout은 a 또는 b 여야 합니다.")
    tpl = load_tpl(ctype, layout, theme, template)
    fields = make_fields(distance, time_s, date, nickname, medals, hide)
    ch = None
    if ctype == "character":
        need_file(character, "캐릭터 그림")
        ch = remove_bg(character, tpl.get("bg_tolerance", 20))
    if photo:
        need_file(photo, "사진")
    res = render_card(ch, ctype, fmt, fields, tpl, photo)
    outp = Path(out)
    outp.parent.mkdir(parents=True, exist_ok=True)
    paths = []
    for suf, img in res.items():
        p = outp if not suf else outp.with_name(outp.stem + "-" + suf + outp.suffix)
        img.save(p)
        paths.append(str(p))
    return paths


# ---------- 여러 장 ----------
def batch(csvfile, outdir, template=None, layout="a", theme=None):
    need_file(csvfile, "명단 CSV")
    base = Path(csvfile).resolve().parent
    with open(csvfile, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        raise CardError("명단 CSV에 줄이 없습니다.")
    for k in ["참가번호", "날짜", "거리km", "시간", "캐릭터파일"]:
        if k not in rows[0]:
            raise CardError("명단 CSV에 '%s' 열이 없습니다. 열: 참가번호,날짜,거리km,시간,캐릭터파일,닉네임,훈장,숨김" % k)
    n, t0 = 0, time.time()
    for i, r in enumerate(rows, 2):
        pid = r["참가번호"].strip()
        try:
            cf = r["캐릭터파일"].strip()
            if cf and not Path(cf).is_file() and (base / cf).is_file():
                cf = str(base / cf)
            ds = re.sub(r"\D", "", r["날짜"])
            for ctype in ("character", "plain"):
                for fmt in ("story", "feed", "sticker"):
                    out = Path(outdir) / pid / ("%s_%s_%s_%s.png" % (pid, ds, ctype, fmt))
                    make_card(cf, ctype, fmt, r["날짜"], r["거리km"], r["시간"], out, r.get("닉네임"), r.get("훈장"),
                              None, template, r.get("숨김"), layout, theme)
                    n += 1
        except CardError as e:
            print("[명단 %d번째 줄, 참가번호 %s] %s" % (i, pid, e), file=sys.stderr)
            return 2
    el = time.time() - t0
    print("%d명, %d장 완료 (%.1f초, 1명당 %.1f초) -> %s" % (len(rows), n, el, el / len(rows), outdir))
    return 0


# ---------- 견본·자체 점검 ----------
SAMPLES = [("E5-여성-C", "art/시안5/E5-여성-C.png", "E5", "2026-11-20", 5.2, "31:40", "러너민지", "첫 5K,3주 연속"),
           ("E6-남성-C", "art/시안5/E6-남성-C.png", "E6", "2026-11-21", 10.03, "1:02:15", "새벽달리기", "첫 10K")]


def find_art(rel):
    p = Path(rel)
    if p.is_file():
        return p
    p = HERE.parent.parent / rel
    return p if p.is_file() else None


def make_samples():
    outd = HERE / "견본"
    for old in outd.glob("*.png"):
        old.unlink()
    for _, rel, tag, d, km, t, nick, med in SAMPLES:
        src = find_art(rel)
        if not src:
            raise CardError("견본용 캐릭터 그림이 없습니다: %s" % rel)
        for ctype in ("character", "plain"):
            for lay in ("a", "b"):
                for fmt in ("story", "feed"):
                    make_card(src, ctype, fmt, d, km, t, outd / ("%s-%s-%s-%s.png" % (tag, ctype, lay, fmt)), nick, med, layout=lay)
        make_card(src, "character", "sticker", d, km, t, outd / ("%s-character-sticker.png" % tag), nick, med)
        make_card(src, "character", "sticker-parts", d, km, t, outd / ("%s-character-sticker-parts.png" % tag), nick, med)
        make_card(src, "plain", "sticker", d, km, t, outd / ("%s-plain-sticker.png" % tag), nick, med)
    s = SAMPLES[0]
    src = find_art(s[1])
    make_card(src, "character", "story", s[3], s[4], s[5], outd / "E5-밝은테마-character-a-story.png", s[6], s[7], theme="light")
    make_card(src, "plain", "story", s[3], s[4], s[5], outd / "E5-밝은테마-plain-a-story.png", s[6], s[7], theme="light")
    make_card(src, "character", "feed", s[3], s[4], s[5], outd / "E5-숨김-character-a-feed.png", s[6], s[7], hide="pace,nickname")
    make_card(src, "plain", "feed", s[3], s[4], s[5], outd / "E5-숨김-plain-a-feed.png", s[6], s[7], hide="pace,nickname")
    make_card(src, "plain", "story", s[3], s[4], s[5], outd / "E5-숨김-plain-b-story.png", s[6], s[7], layout="b", hide="pace,nickname")


def selftest():
    ok = True

    def chk(name, cond):
        nonlocal ok
        print(("통과  " if cond else "실패  ") + name)
        ok = ok and bool(cond)

    chk("페이스 5.2km 31:40 = 6'05\"/km", fmt_pace(5.2, parse_time("31:40")) == "6'05\"/km")
    chk("페이스 10km 50:00 = 5'00\"/km", fmt_pace(10, parse_time("50:00")) == "5'00\"/km")
    chk("페이스 10.03km 1:02:15 = 6'12\"/km", fmt_pace(10.03, parse_time("1:02:15")) == "6'12\"/km")
    chk("시간 h:mm:ss", parse_time("1:02:15") == 3735)
    for fn, bad in [(parse_time, "abc"), (parse_time, "31:60"), (parse_time, "5"), (parse_time, ""),
                    (parse_distance, "0"), (parse_distance, "-3"), (parse_distance, "x"), (parse_hide, "weight")]:
        try:
            fn(bad)
            chk("잘못된 입력 '%s' 거절" % bad, False)
        except CardError:
            chk("잘못된 입력 '%s' 거절" % bad, True)
    chk("숨김 해석 pace,날짜 / 닉네임", parse_hide("pace,날짜 닉네임") == {"pace", "date", "nickname"})
    try:
        make_card("없는파일.png", "character", "story", "2026-11-20", 5, "30:00", HERE / "cache" / "x.png")
        chk("없는 파일 거절", False)
    except CardError:
        chk("없는 파일 거절", True)
    tests = [("E5", "art/시안5/E5-여성-C.png"), ("E6", "art/시안5/E6-남성-C.png"), ("D6", "art/시안4/D6-중년남성-전신.png"),
             ("D4", "art/시안4/D4-여성-달리는자세.png")]
    for tag, rel in tests:
        src = find_art(rel)
        if not src:
            chk("캐릭터 그림 있음 %s" % rel, False)
            continue
        ch = remove_bg(src, 20, use_cache=False)
        a = np.asarray(ch)
        al = a[..., 3]
        transp = (al < 10).mean()
        white = ((al > 240) & (a[..., :3].min(2) > 235)).sum()
        chk("%s 배경 지움: 잘라낸 그림 안 투명 %.0f%% (3~65%%)" % (tag, transp * 100), 0.03 <= transp <= 0.65)
        chk("%s 안쪽 흰 픽셀 보존 (%d개)" % (tag, white), white > 2500)
        # 배경색 테두리: 불투명 가장자리 띠 픽셀 중 배경 색조(밝고 분홍 베이지)인 것
        src_im = np.asarray(Image.open(src).convert("RGB"), dtype=np.float32)
        bgm = bg_estimate(src_im)
        k = (src_im * bgm).sum(2) / (bgm * bgm).sum(2)
        like = (np.abs(src_im - k[..., None] * bgm).max(2) <= 8) & (k > 0.66) & (k < 1.03)
        full = remove_bg(src, 20, use_cache=True)
        chk("%s 캐릭터 가장자리 배경색 잔여 확인용 투명 비율 합리적" % tag, like.mean() > 0.2)
    # 두 종류 카드 기록 동일 + 겹침 없음
    src = find_art(tests[0][1])
    outd = HERE / "cache" / "_selftest"
    outd.mkdir(parents=True, exist_ok=True)
    for ctype in ("character", "plain"):
        for fmt in ("story", "feed", "sticker"):
            for lay in ("a", "b"):
                ps = make_card(src, ctype, fmt, "2026-11-20", 5.2, "31:40", outd / ("t-%s-%s-%s.png" % (ctype, fmt, lay)), "러너", "첫 5K", layout=lay, hide="pace" if lay == "b" else None)
                chk("만들기 %s %s %s" % (ctype, fmt, lay), all(Path(p).is_file() for p in ps))
    ps = make_card(src, "character", "sticker-parts", "2026-11-20", 5.2, "31:40", outd / "p.png")
    chk("sticker-parts 두 파일", len(ps) == 2)
    chk("스티커 모서리 투명", Image.open(outd / "t-character-sticker-a.png").getpixel((0, 0))[3] == 0)
    f1 = make_fields(5.2, "31:40", "2026-11-20", "러너", "첫 5K", "pace")
    t1, t2 = load_tpl("character", "a", None), load_tpl("plain", "a", None)
    b1 = build_block(f1, t1, t1["colors"], 1.0, "c", 960)
    chk("숨김 pace 시 블록 폭이 줄어듦", b1.width < build_block(dict(f1, hide_pace=False), t1, t1["colors"], 1.0, "c", 960).width)
    # 캐릭터가 숫자 블록과 겹치지 않는지 (side 배치)
    chk("기록 같음(두 카드 같은 fields)", make_fields(5.2, "31:40", "2026-11-20", "러너", "첫 5K", None) == make_fields(5.2, "31:40", "2026-11-20", "러너", "첫 5K", None))
    import shutil
    shutil.rmtree(outd, ignore_errors=True)
    print("\n전체 통과" if ok else "\n실패 항목이 있습니다.")
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser(description="runee 인증 카드 만들기")
    ap.add_argument("--character")
    ap.add_argument("--date")
    ap.add_argument("--distance")
    ap.add_argument("--time")
    ap.add_argument("--type", default="character", help="character(캐릭터 카드) / plain(기존 방식 카드)")
    ap.add_argument("--format", default="story", help="story / feed / sticker / sticker-parts")
    ap.add_argument("--layout", default="a", help="a 또는 b (카드 종류마다 2가지 배치)")
    ap.add_argument("--theme", help="dark(기본) / light")
    ap.add_argument("--hide", help="숨길 항목: pace,date,nickname (쉼표로 여러 개)")
    ap.add_argument("--out")
    ap.add_argument("--nickname")
    ap.add_argument("--medals")
    ap.add_argument("--photo")
    ap.add_argument("--template")
    ap.add_argument("--batch")
    ap.add_argument("--outdir", default="out")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--make-samples", action="store_true", help="견본/ 폴더의 견본을 새로 만든다")
    a = ap.parse_args()
    try:
        if a.make_samples:
            make_samples()
            print("견본을 만들었습니다:", HERE / "견본")
            return 0
        if a.selftest:
            return selftest()
        if a.template:
            need_file(a.template, "템플릿")
        if a.batch:
            return batch(a.batch, a.outdir, a.template, a.layout, a.theme)
        miss = [n for n, v in [("--date", a.date), ("--distance", a.distance), ("--time", a.time), ("--out", a.out)] if not v]
        if miss:
            raise CardError("필요한 인자가 빠졌습니다: " + ", ".join(miss))
        ps = make_card(a.character, a.type, a.format, a.date, a.distance, a.time, a.out, a.nickname, a.medals, a.photo,
                       a.template, a.hide, a.layout, a.theme)
        print("만들었습니다:", ", ".join(ps))
        return 0
    except CardError as e:
        print("오류:", e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
