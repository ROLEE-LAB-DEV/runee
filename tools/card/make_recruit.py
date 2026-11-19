#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""실험 ① 모집용 그림 3종을 다시 뽑는다.
실행: python tools/card/make_recruit.py   ->  0단계/모집그림/ (인스타 피드 4:5, 스토리 9:16, 커뮤니티 가로)
문구는 아래 TEXT에서만 고친다(0단계/모집글-실험1.md의 표현을 따름).
쓰지 않는 말: 다운로드, 출시, 베타, 무료, 혜택, 선착순, 이모지."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_card as mc  # noqa: E402

ROOT = HERE.parent.parent
ART = ROOT / "art" / "견본세트"
OUT = ROOT / "0단계" / "모집그림"

# ===== 문구 (여기만 고치면 된다) =====
TEXT = {
    "label": "앱을 만들기 전, 손으로 해 보는 작은 실험",
    "title": "달린 기록을\n캐릭터 카드로 만들어 드려요",
    "chips": "2주  ·  30명  ·  보상 없음",
    "target_h": "대상",
    "target": "최근 한 달 안에 러닝 기록을 SNS에 올려 본 만 19세 이상 러너",
    "get_h": "받는 것",
    "get": "달린 기록 2건의 날짜 · 거리 · 시간",
    "noget_h": "안 받는 것",
    "noget": "심박 · 달린 경로 · 얼굴 사진",
    "apply": {"feed": "신청: 프로필 링크", "story": "신청: 프로필 링크", "community": "신청: 글 아래 신청 폼"},
}
# 보여 줄 견본 캐릭터 번호(art/견본세트/0N-*-a.png)와 카드에 쓸 번호
CHARS = [1, 2, 4, 5, 6]
CARD_ID = 3
CARD_RECORD = ("2026-11-22", 10.03, "1:02:15", None, None)
# =====================================

INK = (36, 36, 56)
SUB = (96, 100, 122)
ACC = (232, 88, 28)
BG = (250, 247, 242)


def art_a(n):
    ps = sorted(ART.glob("0%d-*-a.png" % n))
    return ps[0] if ps else None


def wrap(draw, text, f, maxw):
    out = []
    for para in text.split("\n"):
        line = ""
        for word in para.split(" "):
            t = (line + " " + word).strip()
            if draw.textlength(t, font=f) <= maxw:
                line = t
            else:
                if line:
                    out.append(line)
                line = word
                while draw.textlength(line, font=f) > maxw:  # 단어가 너무 길면 글자 단위로
                    k = len(line)
                    while k > 1 and draw.textlength(line[:k], font=f) > maxw:
                        k -= 1
                    out.append(line[:k])
                    line = line[k:]
        out.append(line)
    return out


def text_block(draw, x, y, text, f, fill, maxw, lh=1.3, align="l"):
    lines = wrap(draw, text, f, maxw)
    for ln in lines:
        w = draw.textlength(ln, font=f)
        draw.text((x + (maxw - w) / 2 if align == "c" else x, y), ln, font=f, fill=fill)
        y += int(f.size * lh)
    return y


def shadowed(im, radius=18):
    pad = radius * 3
    sh = Image.new("RGBA", (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    a = Image.new("L", im.size, 255)
    mask = Image.new("L", sh.size, 0)
    mask.paste(a, (pad, pad + 10))
    mask = mask.filter(ImageFilter.GaussianBlur(radius))
    sh.putalpha(mask.point(lambda v: int(v * 0.35)))
    sh.alpha_composite(im, (pad, pad))
    return sh


def rounded(im, r):
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=r, fill=255)
    out = im.convert("RGBA")
    out.putalpha(m)
    return out


def load_assets():
    chars = []
    for n in CHARS:
        p = art_a(n)
        if p:
            chars.append(mc.remove_bg(p, 20))
    cp = art_a(CARD_ID) or art_a(CHARS[0])
    tmp = HERE / "cache" / "_recruit_card.png"
    mc.make_card(cp, "character", "story", CARD_RECORD[0], CARD_RECORD[1], CARD_RECORD[2], tmp, CARD_RECORD[3])
    card = Image.open(tmp).convert("RGBA")
    tmp.unlink()
    return chars, card


def art_row(chars, card, band_h, max_w):
    """캐릭터들 사이에 카드 한 장(가운데). 폭이 넘치면 줄인다."""
    ch_h = int(band_h * 0.84)
    cd = shadowed(rounded(card.resize((int(card.width * band_h / card.height), band_h), Image.LANCZOS), 22))
    cs = [c.resize((int(c.width * ch_h / c.height), ch_h), Image.LANCZOS) for c in chars]
    mid = len(cs) // 2
    seq = cs[:mid] + [cd] + cs[mid:]
    overlap = int(ch_h * 0.13)
    total = sum(i.width for i in seq) - overlap * (len(seq) - 1)
    if total > max_w:
        s = max_w / total
        seq = [i.resize((int(i.width * s), int(i.height * s)), Image.LANCZOS) for i in seq]
        overlap = int(overlap * s)
        total = sum(i.width for i in seq) - overlap * (len(seq) - 1)
    H = max(i.height for i in seq)
    row = Image.new("RGBA", (total, H), (0, 0, 0, 0))
    x = 0
    order = list(range(len(seq)))
    # 카드를 맨 뒤(먼저 그림)로 두고 캐릭터가 앞에 오게
    order.sort(key=lambda k: 0 if seq[k] is cd or k == mid else 1)
    pos = []
    for im in seq:
        pos.append(x)
        x += im.width - overlap
    for k in order:
        im = seq[k]
        row.alpha_composite(im, (pos[k], H - im.height))
    return row


def chips(draw, cx, y, text, f, pad=34):
    w = draw.textlength(text, font=f)
    h = int(f.size * 1.9)
    draw.rounded_rectangle([cx - w / 2 - pad, y, cx + w / 2 + pad, y + h], radius=h // 2, fill=ACC)
    draw.text((cx, y + h / 2), text, font=f, fill=(255, 255, 255), anchor="mm")
    return y + h


def facts(draw, x, y, maxw, fh, fb, gap):
    for h, t in (("target_h", "target"), ("get_h", "get"), ("noget_h", "noget")):
        draw.text((x, y), TEXT[h], font=fh, fill=ACC)
        y += int(fh.size * 1.35)
        y = text_block(draw, x, y, TEXT[t], fb, INK, maxw, 1.32)
        y += gap
    return y


def vertical(W, H, key, chars, card, top, bottom, title_sz, art_h):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    m = 70
    y = top
    d.text((W / 2, y), TEXT["label"], font=mc.font(int(W * 0.033), True), fill=ACC, anchor="ma")
    y += int(W * 0.033 * 1.9)
    y = text_block(d, m, y, TEXT["title"], mc.font(title_sz, True), INK, W - 2 * m, 1.25, "c")
    y += int(title_sz * 0.25)
    row = art_row(chars, card, art_h, W - 40)
    base = img.convert("RGBA")
    base.alpha_composite(row, ((W - row.width) // 2, y))
    img = base.convert("RGB")
    d = ImageDraw.Draw(img)
    y += row.height + int(title_sz * 0.3)
    y = chips(d, W / 2, y, TEXT["chips"], mc.font(int(W * 0.04), True)) + int(title_sz * 0.35)
    fb, fh = mc.font(int(W * 0.033), False), mc.font(int(W * 0.03), True)
    y = facts(d, m + 20, y, W - 2 * m - 40, fh, fb, int(W * 0.012))
    # 신청 안내 (아래 고정)
    ah = int(W * 0.1)
    ay = H - bottom - ah
    d.rounded_rectangle([m, ay, W - m, ay + ah], radius=ah // 2, fill=INK)
    d.text((W / 2, ay + ah / 2), TEXT["apply"][key], font=mc.font(int(W * 0.04), True), fill=(255, 255, 255), anchor="mm")
    if y > ay - 10:
        print("경고: %s 글이 신청 안내와 겹칩니다(y=%d, 신청=%d). 크기를 줄이세요." % (key, y, ay), file=sys.stderr)
    return img


def horizontal(W, H, chars, card):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    m = 60
    tw = int(W * 0.56)
    y = 56
    d.text((m, y), TEXT["label"], font=mc.font(26, True), fill=ACC)
    y += 52
    y = text_block(d, m, y, TEXT["title"], mc.font(54, True), INK, tw, 1.22)
    y += 18
    fc = mc.font(30, True)
    cw = d.textlength(TEXT["chips"], font=fc)
    d.rounded_rectangle([m, y, m + cw + 56, y + 58], radius=29, fill=ACC)
    d.text((m + 28 + cw / 2, y + 29), TEXT["chips"], font=fc, fill=(255, 255, 255), anchor="mm")
    y += 58 + 26
    y = facts(d, m, y, tw, mc.font(24, True), mc.font(27, False), 12)
    ah = 62
    ay = H - 50 - ah
    aw = d.textlength(TEXT["apply"]["community"], font=mc.font(28, True)) + 70
    d.rounded_rectangle([m, ay, m + aw, ay + ah], radius=31, fill=INK)
    d.text((m + aw / 2, ay + ah / 2), TEXT["apply"]["community"], font=mc.font(28, True), fill=(255, 255, 255), anchor="mm")
    if y > ay - 8:
        print("경고: 커뮤니티 글이 신청 안내와 겹칩니다(y=%d, 신청=%d)." % (y, ay), file=sys.stderr)
    # 오른쪽: 카드 + 캐릭터 3명 겹침
    ax0 = int(W * 0.58)
    aw_ = W - ax0 - 30
    cd = shadowed(rounded(card.resize((int(card.width * 560 / card.height), 560), Image.LANCZOS), 20))
    base = img.convert("RGBA")
    base.alpha_composite(cd, (ax0 + aw_ - cd.width - 10, 70))
    cs = chars[:3]
    xs = [ax0 - 10, ax0 + 110, ax0 + 230]
    hs = [430, 470, 440]
    for c, x, hh in zip(cs, xs, hs):
        s = c.resize((int(c.width * hh / c.height), hh), Image.LANCZOS)
        base.alpha_composite(s, (x, H - 30 - hh))
    return base.convert("RGB")


def main():
    chars, card = load_assets()
    if not chars:
        print("오류: art/견본세트/에서 캐릭터 그림을 찾지 못했습니다.", file=sys.stderr)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    vertical(1080, 1350, "feed", chars, card, 50, 36, 58, 340).save(OUT / "인스타-피드-4x5.png")
    vertical(1080, 1920, "story", chars, card, 260, 300, 74, 640).save(OUT / "인스타-스토리-9x16.png")
    horizontal(1200, 900, chars, card).save(OUT / "커뮤니티-가로-4x3.png")
    print("완료:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
