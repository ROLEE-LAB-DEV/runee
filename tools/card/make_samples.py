#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""실험 ①용 견본 묶음을 art/견본세트/의 그림으로 한 번에 다시 만든다.
실행: python tools/card/make_samples.py
결과: 0단계/견본/ (캐릭터-고르기.png, 자세-한눈에.png, 카드/, 카드-비교-한눈에.png, 사진위-스티커-견본.png)
그림이 바뀌면(파일 수정 시각) 배경 지운 저장본도 새로 만든다. 없는 그림은 건너뛰고 알려 준다."""
import random
import re
import sys
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_card as mc  # noqa: E402

ROOT = HERE.parent.parent
ART = ROOT / "art" / "견본세트"
OUT = ROOT / "0단계" / "견본"
CARDS = OUT / "카드"

# 사람마다 다른 가짜 기록
RECORDS = {
    1: ("2026-11-20", 5.20, "31:40", "러너 1", "첫 5K,3주 연속"),
    2: ("2026-11-21", 7.01, "45:12", "러너 2", "첫 7K"),
    3: ("2026-11-22", 10.03, "1:02:15", "러너 3", "첫 10K"),
    4: ("2026-11-23", 3.50, "22:05", "러너 4", ""),
    5: ("2026-11-24", 5.00, "36:30", "러너 5", "첫 5K"),
    6: ("2026-11-25", 8.12, "48:40", "러너 6", "첫 8K,5회 달리기"),
}
BG_LIGHT = (250, 247, 242)


def find_art():
    """{번호: {'a': Path, 'b': Path, 'c': Path}}"""
    d = {}
    for p in sorted(ART.glob("0?-*-?.png")):
        m = re.match(r"0(\d)-.*-([abc])\.png$", p.name)
        if m:
            d.setdefault(int(m.group(1)), {})[m.group(2)] = p
    return d


def cutout(p):
    return mc.remove_bg(p, 20)


def fit(im, w=None, h=None):
    s = min((w or 10 ** 9) / im.width, (h or 10 ** 9) / im.height)
    return im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)


def label(draw, xy, text, size, fill=(40, 40, 60), anchor="mm", bold=True):
    draw.text(xy, text, font=mc.font(size, bold), fill=fill, anchor=anchor)


def clean_cache(art):
    """그림이 바뀌어 낡은 저장본이 된 것을 지운다(같은 그림의 가장 최근 저장본만 남김)."""
    cdir = HERE / "cache"
    for p in art:
        olds = sorted(cdir.glob(p.stem + "-*.png"), key=lambda f: f.stat().st_mtime)
        for f in olds[:-1]:
            f.unlink()


def choose_sheet(art):
    W, cols = 1080, 3
    cw, ch_h, gap = W // cols, 560, 0
    n = len(art)
    rows = (n + cols - 1) // cols
    H = rows * (ch_h + 120) + 40
    img = Image.new("RGB", (W, H), BG_LIGHT)
    d = ImageDraw.Draw(img)
    for i, k in enumerate(sorted(art)):
        if "a" not in art[k]:
            continue
        r, c = divmod(i, cols)
        ch = fit(cutout(art[k]["a"]), cw - 50, ch_h)
        cx, y0 = c * cw + cw // 2, 30 + r * (ch_h + 120)
        base = Image.new("RGBA", img.size, (0, 0, 0, 0))
        base.alpha_composite(ch, (cx - ch.width // 2, y0 + ch_h - ch.height))
        img.paste(base, (0, 0), base)
        d.ellipse([cx - 34, y0 + ch_h + 14, cx + 34, y0 + ch_h + 82], fill=(255, 138, 76))
        label(d, (cx, y0 + ch_h + 48), str(k), 46, (255, 255, 255))
    img.save(OUT / "캐릭터-고르기.png")


def pose_sheet(art):
    cw, chh = 300, 440
    W, H = 70 + 3 * cw + 20, 60 + len(art) * chh + 20
    img = Image.new("RGB", (W, H), BG_LIGHT)
    d = ImageDraw.Draw(img)
    for j, (k, nm) in enumerate(zip("abc", ("a 서 있기", "b 달리기", "c 상반신"))):
        label(d, (70 + j * cw + cw // 2, 30), nm, 28)
    for i, key in enumerate(sorted(art)):
        y0 = 60 + i * chh
        label(d, (35, y0 + chh // 2), str(key), 40)
        for j, k in enumerate("abc"):
            x0 = 70 + j * cw
            if k not in art[key]:
                label(d, (x0 + cw // 2, y0 + chh // 2), "없음", 30, (170, 60, 60))
                continue
            ch = fit(cutout(art[key][k]), cw - 20, chh - 20)
            base = Image.new("RGBA", img.size, (0, 0, 0, 0))
            base.alpha_composite(ch, (x0 + (cw - ch.width) // 2, y0 + chh - 10 - ch.height))
            img.paste(base, (0, 0), base)
    img.save(OUT / "자세-한눈에.png")


def make_cards(art):
    CARDS.mkdir(parents=True, exist_ok=True)
    for old in CARDS.glob("*.png"):
        old.unlink()
    made = []
    for k in sorted(art):
        if "a" not in art[k]:
            continue
        date, km, t, nick, med = RECORDS[k]
        for ctype in ("character", "plain"):
            for fmt in ("story", "feed", "sticker"):
                p = CARDS / ("0%d_%s_%s.png" % (k, ctype, fmt))
                mc.make_card(art[k]["a"], ctype, fmt, date, km, t, p, nick, med)
                made.append(p)
        if "b" in art[k]:
            p = CARDS / ("0%d_character-run_story.png" % k)
            mc.make_card(art[k]["b"], "character", "story", date, km, t, p, nick, med)
            made.append(p)
    return made


def compare_sheet(art):
    ids = [k for k in (1, 3, 5) if k in art and "a" in art[k]] or sorted(art)[:3]
    h = 760
    gap, pad = 16, 30
    pairs = []
    for k in ids:
        a = Image.open(CARDS / ("0%d_character_story.png" % k)).convert("RGB")
        b = Image.open(CARDS / ("0%d_plain_story.png" % k)).convert("RGB")
        pairs.append((fit(a, h=h), fit(b, h=h)))
    w1 = pairs[0][0].width
    W = pad + sum(p[0].width + p[1].width + gap + 40 for p in pairs) + pad - 40
    img = Image.new("RGB", (W, h + 150), BG_LIGHT)
    d = ImageDraw.Draw(img)
    x = pad
    for a, b in pairs:
        label(d, (x + a.width // 2, 55), "캐릭터 카드", 30)
        label(d, (x + a.width + gap + b.width // 2, 55), "기존 방식 카드", 30)
        img.paste(a, (x, 100))
        img.paste(b, (x + a.width + gap, 100))
        x += a.width + b.width + gap + 40
    img.save(OUT / "카드-비교-한눈에.png")


def night_river(w, h, seed=7):
    """한강 야경 느낌의 단순한 그러데이션·도형 배경(실제 사진 아님)"""
    rnd = random.Random(seed)
    img = mc.gradient((w, h), (14, 22, 52), (86, 60, 110)).convert("RGBA")
    d = ImageDraw.Draw(img, "RGBA")
    d.ellipse([w * 0.72, h * 0.08, w * 0.72 + 90, h * 0.08 + 90], fill=(250, 240, 200, 235))
    hor = int(h * 0.58)
    x = 0
    while x < w:
        bw, bh = rnd.randint(40, 110), rnd.randint(int(h * 0.08), int(h * 0.28))
        d.rectangle([x, hor - bh, x + bw, hor], fill=(18, 20, 40, 255))
        for wy in range(hor - bh + 12, hor - 8, 22):
            for wx in range(x + 8, x + bw - 8, 18):
                if rnd.random() < 0.45:
                    d.rectangle([wx, wy, wx + 7, wy + 10], fill=(255, 214, 120, 220))
        x += bw + rnd.randint(2, 14)
    d.rectangle([0, hor, w, h], fill=(16, 28, 62, 255))
    for i in range(70):
        yy = rnd.randint(hor + 6, h - 6)
        xx = rnd.randint(0, w)
        ln = rnd.randint(30, 140)
        d.rectangle([xx, yy, xx + ln, yy + 3], fill=(255, 190, 110, rnd.randint(40, 110)))
    d.rectangle([0, int(h * 0.80), w, int(h * 0.80) + 14], fill=(40, 44, 70, 255))
    return img


def sticker_sheet(art):
    k = 1 if 1 in art else sorted(art)[0]
    pw, ph = 900, 1200
    img = Image.new("RGB", (pw * 2 + 60, ph + 150), BG_LIGHT)
    d = ImageDraw.Draw(img)
    for i, (ctype, name) in enumerate((("character", "캐릭터 카드 스티커"), ("plain", "기존 방식 카드 스티커"))):
        x0 = 20 + i * (pw + 20)
        bg = night_river(pw, ph)
        st = Image.open(CARDS / ("0%d_%s_sticker.png" % (k, ctype))).convert("RGBA")
        st = fit(st, w=int(pw * 0.78), h=int(ph * 0.82))
        bg.alpha_composite(st, ((pw - st.width) // 2, int(ph * 0.1)))
        img.paste(bg.convert("RGB"), (x0, 110))
        label(d, (x0 + pw // 2, 55), name, 36)
    img.save(OUT / "사진위-스티커-견본.png")


def main():
    art = find_art()
    if not art:
        print("오류: art/견본세트/에서 그림을 찾지 못했습니다.", file=sys.stderr)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    allp = [p for v in art.values() for p in v.values()]
    missing = [("0%d-%s" % (k, c)) for k in range(1, 7) for c in "abc" if k not in art or c not in art[k]]
    if missing:
        print("없는 그림(건너뜀):", ", ".join(missing))
    choose_sheet(art)
    pose_sheet(art)
    made = make_cards(art)
    compare_sheet(art)
    sticker_sheet(art)
    clean_cache(allp)
    print("완료: 그림 %d장, 카드 %d장 -> %s" % (len(allp), len(made), OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
