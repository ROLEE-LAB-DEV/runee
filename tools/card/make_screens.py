#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""기관 질의에 붙일 '화면 흐름 설명용 시안'을 그린다 (실제 앱 화면이 아님).
실행: python tools/card/make_screens.py -> 법무/화면시안/ (화면별 8장 + 흐름-한눈에.png)
화면 목록은 법무/게임물-사전확인-준비.md 8장을 따른다. 1·2단계에 없는 것(경주, 성능 아이템, 확률 상품, 순위 경품)은 그리지 않는다."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_card as mc  # noqa: E402

ROOT = HERE.parent.parent
ART = ROOT / "art" / "견본세트"
OUT = ROOT / "법무" / "화면시안"

PW, PH = 540, 1100          # 폰 전체
SX, SY, SW, SH = 14, 14, 512, 1072  # 화면 영역
BG = (250, 248, 244)
INK = (36, 36, 56)
SUB = (110, 114, 134)
ACC = (232, 88, 28)
LINE = (222, 218, 210)
CAPTION_H = 70


def F(s, b=True):
    return mc.font(s, b)


def char(n, h):
    ps = sorted(ART.glob("0%d-*-a.png" % n))
    im = mc.remove_bg(ps[0], 20)
    return im.resize((int(im.width * h / im.height), h), Image.LANCZOS)


class Screen:
    def __init__(self, title, step):
        self.img = Image.new("RGBA", (PW, PH), (0, 0, 0, 0))
        d = ImageDraw.Draw(self.img)
        d.rounded_rectangle([0, 0, PW - 1, PH - 1], radius=64, fill=(30, 30, 40))
        d.rounded_rectangle([SX, SY, SX + SW, SY + SH], radius=52, fill=BG)
        self.d = d
        self.d.rounded_rectangle([PW // 2 - 50, SY + 10, PW // 2 + 50, SY + 30], radius=10, fill=(30, 30, 40))
        d.text((SX + 34, SY + 52), "설명용 시안", font=F(20), fill=ACC)
        d.text((SX + SW - 34, SY + 52), step, font=F(20, False), fill=SUB, anchor="ra")
        d.text((SX + 34, SY + 100), title, font=F(36), fill=INK)
        self.y = SY + 170

    def text(self, t, size=24, fill=INK, bold=False, x=None, maxw=None, lh=1.35):
        x = SX + 34 if x is None else x
        maxw = SW - 68 if maxw is None else maxw
        for line in wrap(self.d, t, F(size, bold), maxw):
            self.d.text((x, self.y), line, font=F(size, bold), fill=fill)
            self.y += int(size * lh)
        return self.y

    def button(self, t, y=None, fill=ACC, color=(255, 255, 255)):
        y = SY + SH - 120 if y is None else y
        self.d.rounded_rectangle([SX + 34, y, SX + SW - 34, y + 70], radius=35, fill=fill)
        self.d.text((SX + SW / 2, y + 35), t, font=F(28), fill=color, anchor="mm")

    def box(self, x0, y0, x1, y1, fill=(255, 255, 255), outline=LINE, r=22, w=2):
        self.d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=fill, outline=outline, width=w)

    def toggle(self, x, y, on):
        self.d.rounded_rectangle([x, y, x + 64, y + 34], radius=17, fill=ACC if on else (200, 200, 205))
        cx = x + 47 if on else x + 17
        self.d.ellipse([cx - 13, y + 4, cx + 13, y + 30], fill=(255, 255, 255))

    def paste(self, im, x, y):
        self.img.alpha_composite(im, (int(x), int(y)))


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
        out.append(line)
    return out


# ---------- 8개 화면 ----------
def s1():
    s = Screen("내 러너 캐릭터 고르기", "1 / 8")
    s.text("미리 그려 둔 캐릭터 중에서 골라요. 기본 체형은 이후 바뀌지 않아요.", 22, SUB)
    ids = [1, 2, 3, 4, 5, 6]
    y0 = s.y + 20
    cw, ch = 140, 270
    for i, n in enumerate(ids):
        r, c = divmod(i, 3)
        x = SX + 34 + c * (cw + 12)
        y = y0 + r * (ch + 12)
        sel = i == 2
        s.box(x, y, x + cw, y + ch, fill=(255, 243, 235) if sel else (255, 255, 255), outline=ACC if sel else LINE, w=4 if sel else 2)
        im = char(n, ch - 56)
        s.paste(im, x + (cw - im.width) // 2, y + 14)
        s.d.text((x + cw / 2, y + ch - 24), str(i + 1), font=F(24), fill=SUB, anchor="mm")
    s.button("이 캐릭터로 시작")
    return s


def s2():
    s = Screen("접근 권한 안내", "2 / 8")
    s.text("필수", 26, ACC, True)
    s.y += 6
    s.box(SX + 34, s.y, SX + SW - 34, s.y + 134)
    s.d.text((SX + 60, s.y + 22), "달린 기록 읽기", font=F(28), fill=INK)
    s.d.text((SX + 60, s.y + 66), "폰의 건강 데이터 저장소에서", font=F(20, False), fill=SUB)
    s.d.text((SX + 60, s.y + 94), "날짜·거리·시간을 읽어요", font=F(20, False), fill=SUB)
    s.y += 160
    s.text("선택", 26, ACC, True)
    s.y += 6
    for name, note in (("달린 경로", "카드에 선으로 넣을 때만"), ("심박", "쓰는 기능이 생길 때만"), ("사진", "내 사진 위에 얹을 때만"), ("알림", "받고 싶을 때만")):
        s.box(SX + 34, s.y, SX + SW - 34, s.y + 96)
        s.d.text((SX + 60, s.y + 16), name, font=F(26), fill=INK)
        s.d.text((SX + 60, s.y + 56), note, font=F(19, False), fill=SUB)
        s.toggle(SX + SW - 34 - 90, s.y + 31, False)
        s.y += 112
    s.y += 6
    s.text("선택 권한은 그 기능을 처음 쓸 때 물어봐요. 거부해도 앱을 계속 쓸 수 있어요.", 20, SUB)
    s.button("계속")
    return s


def s3():
    s = Screen("달린 기록", "3 / 8")
    s.text("건강 앱에서 읽어 온 기록이에요. 앱이 직접 측정하지 않아요.", 21, SUB)
    s.y += 12
    for d_, km, t in (("11월 22일", "10.03 km", "1:02:15"), ("11월 20일", "5.20 km", "31:40"), ("11월 17일", "6.40 km", "39:10"), ("11월 14일", "3.50 km", "22:05")):
        s.box(SX + 34, s.y, SX + SW - 34, s.y + 128)
        s.d.text((SX + 60, s.y + 22), d_, font=F(22, False), fill=SUB)
        s.d.text((SX + 60, s.y + 58), km, font=F(40), fill=INK)
        s.d.text((SX + SW - 60, s.y + 66), t, font=F(30), fill=INK, anchor="ra")
        s.d.text((SX + SW - 60, s.y + 24), "카드 만들기 >", font=F(20), fill=ACC, anchor="ra")
        s.y += 144
    s.text("직접 입력한 기록은 대회에 쓰지 않아요.", 20, SUB)
    return s


def s4():
    s = Screen("인증 카드 만들기", "4 / 8")
    # 사진 자리(그려 넣은 단순 배경)
    x0, y0, x1, y1 = SX + 34, s.y, SX + SW - 34, s.y + 520
    g = mc.gradient((x1 - x0, y1 - y0), (60, 90, 150), (240, 170, 120)).convert("RGBA")
    mask = Image.new("L", g.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, g.width - 1, g.height - 1], radius=22, fill=255)
    g.putalpha(mask)
    gd = ImageDraw.Draw(g)
    for bx in range(10, g.width, 60):
        gd.rectangle([bx, g.height - 120 - (bx * 7 % 90), bx + 40, g.height], fill=(40, 44, 80, 255))
    s.paste(g, x0, y0)
    d = s.d
    d.text((x0 + 150, y0 + 18), "내 사진 자리", font=F(20, False), fill=(255, 255, 255))
    st = Image.open(HERE / "cache" / "_screen_sticker.png")
    st = st.resize((int(st.width * 400 / st.height), 400), Image.LANCZOS)
    s.paste(st, x0 + (x1 - x0 - st.width) // 2, y0 + 60)
    s.y = y1 + 20
    xx = x0
    for i, t in enumerate(("스티커", "캐릭터만")):
        w = int(d.textlength(t, font=F(24))) + 44
        d.rounded_rectangle([xx, s.y, xx + w, s.y + 52], radius=26, fill=ACC if i == 0 else (255, 255, 255), outline=ACC)
        d.text((xx + w / 2, s.y + 26), t, font=F(24), fill=(255, 255, 255) if i == 0 else ACC, anchor="mm")
        xx += w + 12
    s.y += 70
    s.text("숨기기: 페이스  날짜  닉네임", 22, SUB)
    s.button("저장·공유로")
    return s


def s5():
    s = Screen("저장·공유", "5 / 8")
    card = Image.open(HERE / "cache" / "_screen_card.png").convert("RGBA")
    card = card.resize((int(card.width * 560 / card.height), 560), Image.LANCZOS)
    s.paste(card, SX + (SW - card.width) // 2, s.y)
    s.y += 590
    s.box(SX + 34, s.y, SX + SW - 34 - 8 - (SW - 68) // 2, s.y + 70, fill=(255, 255, 255), outline=ACC)
    s.d.text((SX + 34 + (SW - 68) // 4 - 4, s.y + 35), "이미지 저장", font=F(25), fill=ACC, anchor="mm")
    s.d.rounded_rectangle([SX + 34 + (SW - 68) // 2 + 8, s.y, SX + SW - 34, s.y + 70], radius=35, fill=ACC)
    s.d.text((SX + 34 + (SW - 68) * 3 // 4 + 4, s.y + 35), "공유하기", font=F(25), fill=(255, 255, 255), anchor="mm")
    s.y += 96
    s.text("누를 때만 저장·공유돼요. 자동으로 올리지 않아요.", 21, SUB)
    return s


def s6():
    s = Screen("내 캐릭터", "6 / 8")
    im = char(3, 420)
    s.paste(im, SX + 34, s.y - 10)
    xx = SX + 34 + im.width + 20
    yy = s.y + 6
    for lab, val in (("누적 거리", "123.4 km"), ("누적 시간", "13시간 20분"), ("달린 횟수", "21회")):
        s.d.text((xx, yy), lab, font=F(20, False), fill=SUB)
        s.d.text((xx, yy + 28), val, font=F(32), fill=INK)
        yy += 100
    s.y += 440
    s.text("이번 주 활동  3회", 26, INK, True)
    s.y += 8
    xx = SX + 34
    for t in ("첫 5K", "첫 10K", "3주 연속"):
        w = int(s.d.textlength(t, font=F(22))) + 40
        s.d.rounded_rectangle([xx, s.y, xx + w, s.y + 50], radius=25, fill=(255, 243, 235), outline=ACC)
        s.d.text((xx + w / 2, s.y + 25), t, font=F(22), fill=ACC, anchor="mm")
        xx += w + 10
    s.y += 78
    s.box(SX + 34, s.y, SX + SW - 34, s.y + 100)
    s.d.text((SX + 60, s.y + 18), "몸 관련 변화 표현", font=F(24), fill=INK)
    s.d.text((SX + 60, s.y + 58), "켜고 끌 수 있어요", font=F(19, False), fill=SUB)
    s.toggle(SX + SW - 34 - 90, s.y + 33, True)
    s.y += 124
    s.text("성장은 달린 거리·시간·횟수로만 쌓여요. 쉬어도 얻은 모습은 줄지 않아요.", 20, SUB)
    return s


def s7():
    s = Screen("기간형 완주 대회", "7 / 8")
    s.text("실제로 달린 기록으로 참여해요.", 22, SUB)
    s.y += 14
    s.box(SX + 34, s.y, SX + SW - 34, s.y + 250, fill=(255, 255, 255))
    s.d.text((SX + 60, s.y + 24), "가을 완주 대회 (예시)", font=F(30), fill=INK)
    s.d.text((SX + 60, s.y + 76), "기간  11월 1일 ~ 11월 30일", font=F(22, False), fill=SUB)
    s.d.text((SX + 60, s.y + 112), "조건  기간 안에 합계 50 km 달리기", font=F(22, False), fill=SUB)
    s.d.rounded_rectangle([SX + 60, s.y + 170, SX + SW - 60, s.y + 196], radius=13, fill=(235, 230, 222))
    s.d.rounded_rectangle([SX + 60, s.y + 170, SX + 60 + int((SW - 120) * 0.62), s.y + 196], radius=13, fill=ACC)
    s.d.text((SX + 60, s.y + 208), "내 기록 31.0 / 50 km", font=F(20, False), fill=SUB)
    s.y += 280
    s.text("마감 뒤에 완주하면 디지털 완주 카드와 훈장을 받아요.", 22, INK)
    s.y += 8
    s.box(SX + 34, s.y, SX + SW - 34, s.y + 120, fill=(255, 243, 235), outline=ACC)
    s.d.text((SX + SW / 2, s.y + 60), "완주 훈장 (디지털)", font=F(28), fill=ACC, anchor="mm")
    s.y += 144
    s.text("순위나 상품은 없어요.", 21, SUB)
    s.button("참여 신청")
    return s


def s8():
    s = Screen("꾸미기 (2단계)", "8 / 8")
    s.text("외형만 바뀌어요. 능력치나 기록에는 영향이 없어요.", 21, SUB)
    s.y += 10
    cols = [(255, 200, 190), (190, 230, 205), (200, 190, 235), (255, 230, 160), (180, 210, 245), (240, 200, 220)]
    names = ["모자 색", "양말 무늬", "시계 줄", "바람막이", "문신 스티커", "이름표"]
    cw, chh = 216, 250
    for i in range(6):
        r, c = divmod(i, 2)
        x = SX + 34 + c * (cw + 12)
        y = s.y + r * (chh + 12)
        s.box(x, y, x + cw, y + chh)
        s.d.rounded_rectangle([x + 40, y + 20, x + cw - 40, y + 128], radius=20, fill=cols[i])
        s.d.text((x + cw / 2, y + 156), names[i], font=F(24), fill=INK, anchor="mm")
        s.d.text((x + cw / 2, y + 200), "1,100원", font=F(24, False), fill=SUB, anchor="mm")
    s.y += 3 * (chh + 12) + 4
    s.text("가격 표시 예시 · 외형 상품만 판매", 19, SUB)
    return s


def prepare():
    """화면 4·5에 쓸 카드·스티커 그림(견본 카드 도구로 생성, 저장하지 않고 cache에 임시로 둠)"""
    p = sorted(ART.glob("03-*-a.png"))[0]
    cd = HERE / "cache"
    mc.make_card(p, "character", "sticker", "2026-11-22", 10.03, "1:02:15", cd / "_screen_sticker.png")
    mc.make_card(p, "character", "story", "2026-11-22", 10.03, "1:02:15", cd / "_screen_card.png")


def with_caption(scr_img, name):
    W = PW
    out = Image.new("RGBA", (W, PH + CAPTION_H), (255, 255, 255, 0))
    out.alpha_composite(scr_img, (0, 0))
    ImageDraw.Draw(out).text((W / 2, PH + 34), "설명용 시안 · " + name, font=F(24), fill=INK, anchor="mm")
    return out


def main():
    if not any(ART.glob("0?-*-a.png")):
        print("오류: art/견본세트/에서 캐릭터 그림을 찾지 못했습니다.", file=sys.stderr)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    prepare()
    names = ["캐릭터 고르기", "권한 안내", "기록 목록", "인증 카드 만들기", "저장·공유", "내 캐릭터", "완주 대회", "꾸미기"]
    files = ["01-캐릭터고르기", "02-권한안내", "03-기록목록", "04-인증카드만들기", "05-저장공유", "06-내캐릭터", "07-완주대회", "08-꾸미기"]
    shots = []
    for fn, nm, f in zip((s1, s2, s3, s4, s5, s6, s7, s8), names, files):
        im = with_caption(fn().img, nm)
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, (0, 0), im)
        bg.save(OUT / (f + ".png"))
        shots.append((im, nm))
    # 흐름 한눈에: 가로 한 줄
    th = 640
    thumbs = []
    for im, _ in shots:
        thumbs.append(im.resize((int(im.width * th / im.height), th), Image.LANCZOS))
    gap, pad = 50, 40
    W = pad * 2 + sum(t.width for t in thumbs) + gap * (len(thumbs) - 1)
    flow = Image.new("RGB", (W, th + 130), (255, 255, 255))
    d = ImageDraw.Draw(flow)
    d.text((pad, 40), "1·2단계 화면 흐름 (설명용 시안)", font=F(34), fill=INK)
    x = pad
    for i, t in enumerate(thumbs):
        flow.paste(t, (x, 100), t)
        if i < len(thumbs) - 1:
            d.text((x + t.width + gap / 2, 100 + th * 0.45), ">", font=F(40), fill=ACC, anchor="mm")
        x += t.width + gap
    flow.save(OUT / "흐름-한눈에.png")
    for p in ("_screen_sticker.png", "_screen_card.png"):
        (HERE / "cache" / p).unlink(missing_ok=True)
    print("완료:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
