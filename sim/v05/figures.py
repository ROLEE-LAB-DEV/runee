"""Build four 1600×1000 Pillow figures from the saved simulation."""

from functools import lru_cache
import json
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFont

from rules import GROWTH, daily_factor, overflow, warmup

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "design" / "A3-그림"
WINDOWS_FONTS = Path("C:/Windows/Fonts")
WHITE = "#FFFFFF"
INK = "#182637"
GRAY = "#64748B"
GRID = "#E2E8F0"
ORANGE = "#FF6B3D"
MINT = "#14B88F"
BLUE = "#3B82F6"
PURPLE = "#8B5CF6"
STAT_NAMES = ("심폐력", "지속력", "지구력", "스퍼트", "각력")
STAT_COLORS = (ORANGE, MINT, BLUE, PURPLE, "#94A3B8")
OLD_TIERS = ((150, 1), (300, .5))


@lru_cache
def font(size, bold=False):
    return ImageFont.truetype(str(WINDOWS_FONTS / ("malgunbd.ttf" if bold else "malgun.ttf")), size)


def tint(color, weight):
    rgb = ImageColor.getrgb(color)
    return tuple(round(255 + (value - 255) * weight) for value in rgb)


def data(name):
    return json.loads((HERE / "results" / f"{name}.json").read_text(encoding="utf-8"))


class Figure:
    def __init__(self, title, subtitle, note):
        self.image = Image.new("RGB", (1600, 1000), WHITE)
        self.draw = ImageDraw.Draw(self.image)
        self.label(80, 78, title, 54, bold=True, anchor="lm")
        self.label(82, 147, subtitle, 27, fill=GRAY, anchor="lm")
        self.draw.line((80, 192, 1520, 192), fill=GRID, width=2)
        self.draw.line((80, 908, 1520, 908), fill=GRID, width=2)
        self.label(82, 949, note, 24, fill=GRAY, anchor="lm")

    def label(self, x, y, value, size, *, fill=INK, bold=False, anchor="mm"):
        face = font(size, bold)
        bounds = self.draw.textbbox((x, y), str(value), font=face, anchor=anchor)
        assert 0 <= bounds[0] and bounds[2] < 1600 and 0 <= bounds[1] and bounds[3] < 1000, (value, bounds)
        self.draw.text((x, y), str(value), font=face, fill=fill, anchor=anchor)

    def key(self, x, y, color, title, *, dashed=False, marker=False):
        if marker:
            self.draw.rounded_rectangle((x, y - 9, x + 37, y + 9), radius=4, fill=color)
        elif dashed:
            for j in (0, 16, 32):
                self.draw.line((x + j, y, x + j + 9, y), fill=color, width=5)
        else:
            self.draw.line((x, y, x + 43, y), fill=color, width=5)
        self.label(x + 57, y, title, 24, anchor="lm")

    def save(self, filename):
        OUT.mkdir(parents=True, exist_ok=True)
        self.image.save(OUT / filename)


class Axes:
    def __init__(self, figure, box, xlim, ylim):
        self.figure = figure
        self.box = box
        self.xlim = xlim
        self.ylim = ylim

    def xy(self, x, y):
        a, b, c, d = self.box
        xmin, xmax = self.xlim
        ymin, ymax = self.ylim
        return (a + (c - a) * (x - xmin) / (xmax - xmin),
                d - (d - b) * (y - ymin) / (ymax - ymin))

    def grid(self, xticks, yticks, xlabel, ylabel):
        d = self.figure.draw
        left, top, right, bottom = self.box
        for y in yticks:
            _, sy = self.xy(self.xlim[0], y)
            d.line((left, sy, right, sy), fill=GRID, width=2)
            self.figure.label(left - 15, sy, f"{y:g}", 22, fill=GRAY, anchor="rm")
        for x in xticks:
            sx, _ = self.xy(x, self.ylim[0])
            d.line((sx, bottom, sx, bottom + 6), fill=GRAY, width=2)
            self.figure.label(sx, bottom + 26, f"{x:g}", 21, fill=GRAY)
        d.line((left, top, left, bottom, right, bottom), fill=GRAY, width=2)
        self.figure.label(left, top - 26, ylabel, 24, bold=True, anchor="lm")
        self.figure.label(right, bottom + 57, xlabel, 23, fill=GRAY, anchor="rm")

    def draw_line(self, xy, color, *, width=6, dashed=False):
        points = [self.xy(x, y) for x, y in xy]
        if dashed:
            for i in range(0, len(points) - 1, 3):
                self.figure.draw.line(points[i:i + 2], fill=color, width=width)
        else:
            self.figure.draw.line(points, fill=color, width=width, joint="curve")


def one_run():
    fig = Figure("한 번의 달리기에서 얼마나 자랄까", "평소 달리는 시간에 따라 분당 성장률이 달라집니다.",
                 "Z5 넘침은 오늘 달린 Z5 시간을 이어 셉니다. 그림은 오늘 첫 달리기입니다.")
    ax = Axes(fig, (160, 360, 1510, 802), (0, 150), (0, 1.10))
    for start, stop, label, color in ((0, 6, "준비", ORANGE), (6, 30, "정점", MINT),
                                       (30, 150, "줄어듦", BLUE)):
        left, _ = ax.xy(start, 0)
        right, _ = ax.xy(stop, 0)
        fig.draw.rectangle((left, 352, right, 802), fill=tint(color, .06))
        fig.label((left + right) / 2, 310, label, 21, fill=GRAY, bold=True)
    fig.key(160, 239, ORANGE, "평소 30분")
    fig.key(430, 239, MINT, "평소 60분")
    fig.key(700, 239, PURPLE, "평소 30분 · Z5 넘침 예시", dashed=True)
    ax.grid(range(0, 151, 15), (0, .25, .5, .75, 1), "달린 시간 (분)", "분당 성장 (배)")
    for typical, color in ((60, MINT), (30, ORANGE)):
        points = [(i, warmup(i) * daily_factor(i, typical)) for i in range(151)]
        ax.draw_line(points, color)
    z5 = [(i, warmup(i) * daily_factor(i, 30) * overflow(4, i))
          for i in range(151)]
    ax.draw_line(z5, PURPLE, dashed=True)
    sx, sy = ax.xy(60, 1)
    fig.draw.ellipse((sx - 6, sy - 6, sx + 6, sy + 6), fill=MINT)
    fig.label(sx + 13, sy - 19, "60분부터 줄어듦", 22, fill=INK, anchor="lm")
    fig.save("곡선-한번의달리기.png")


def old_cumulative(minutes):
    raw = 2 * minutes
    bottom = result = 0.0
    for top, rate in OLD_TIERS:
        result += max(0, min(raw, top) - bottom) * rate
        bottom = top
    return result


def daily():
    fig = Figure("오래 달린 날, 뒤로 갈수록 덜 자라요", "같은 강도 Z2를 한 번에 달린 경우의 하루 성장입니다.",
                 "평소 시간을 넘기면 추가분이 줄어요. 개별 상한에 닿은 능력치부터 멈추고, 합계 상한에 닿으면 모두 멈춰요.")
    results = data("G1")
    upper = max(250, GROWTH.cap_total * 1.12)
    ax = Axes(fig, (160, 338, 1510, 800), (0, 180), (0, upper))
    fig.key(160, 247, ORANGE, "새 · 평소 30분")
    fig.key(465, 247, MINT, "새 · 평소 60분")
    fig.key(770, 247, GRAY, "지금 · 150/300 부하")
    fig.key(1150, 247, PURPLE, f"새 · 합계 상한 {GROWTH.cap_total:g}", dashed=True)
    ax.grid(range(0, 181, 30), range(0, int(upper) + 1, 50), "하루 달린 시간 (분)", "그날의 총 성장 (경험치)")
    ax.draw_line([(i, GROWTH.cap_total) for i in range(181)], PURPLE, width=4, dashed=True)
    ax.draw_line([(i, old_cumulative(i)) for i in range(181)], GRAY, width=4)
    for typical, color in (("30", ORANGE), ("60", MINT)):
        points = [(0, 0), *enumerate(results[typical]["cumulative"], 1)]
        ax.draw_line(points, color)
    for minute, label in ((75, "150 부하"), (150, "300 부하")):
        x, y = ax.xy(minute, old_cumulative(minute))
        fig.draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill=GRAY)
        fig.label(x + 14, y + (24 if minute == 75 else -23), label, 21, fill=GRAY, anchor="lm")
    fig.save("곡선-하루누적.png")


def matrix(fig, x, y, title, rows, values, *, row_width=142, cell_width=109):
    fig.label(x, y, title, 34, bold=True, anchor="lm")
    left = x + row_width
    for i, heading in enumerate(STAT_NAMES):
        fig.label(left + (i + .5) * cell_width, y + 74, heading, 23, bold=True)
    for j, (name, row) in enumerate(zip(rows, values)):
        top = y + 102 + j * 85
        fig.label(x, top + 37, name, 24, bold=True, anchor="lm")
        for i, (value, color) in enumerate(zip(row, STAT_COLORS)):
            a = left + i * cell_width
            b = a + cell_width - 8
            fig.draw.rounded_rectangle((a, top, b, top + 73), radius=11, fill=tint(color, .06 + .24 * value / .70))
            fig.label((a + b) / 2, top + 27, f"{value:.0%}", 23, bold=True)
            fig.draw.rounded_rectangle((a + 11, top + 52, b - 11, top + 57), radius=3, fill=WHITE)
            if value:
                edge = a + 11 + (b - a - 22) * value / .70
                fig.draw.rounded_rectangle((a + 11, top + 52, edge, top + 57), radius=3, fill=color)


def split_tables():
    fig = Figure("속도와 달린 구간에 따라 크는 능력치", "경험치의 20%는 고르게 나누고, 나머지 80%는 두 표에 따라 나눕니다.",
                 "표 안 숫자는 각 몫 안의 배분 비율입니다. 오르막 경험치는 각력에 따로 더합니다.")
    matrix(fig, 80, 263, "속도 표 · 경험치의 60%",
           ("아주 느림", "보통", "조금 빠름", "빠름", "아주 빠름"), GROWTH.splits)
    matrix(fig, 820, 263, "구간 표 · 경험치의 20%",
           ("앞", "가운데", "뒤", "뒤에서 빠름"), GROWTH.phases)
    fig.draw.line((785, 256, 785, 806), fill=GRID, width=2)
    fig.label(81, 838, "기준 속도 대비 경계 · 0.92 / 1.04 / 1.10 / 1.18배", 23, fill=GRAY, anchor="lm")
    fig.label(821, 838, "평소 시간 기준 · 앞 30% 미만 · 뒤 80%부터", 23, fill=GRAY, anchor="lm")
    fig.save("표-속도와구간.png")


def compare():
    g2, g4 = data("G2"), data("G4")
    fig = Figure("새 규칙을 적용한 1년의 성장", "같은 시간으로 운동한 일정과 초보 151명의 가상 기록을 견줍니다.",
                 "몸 평균은 숙련과 단련을 더한 다섯 화면 능력치의 평균입니다. 가상 러너의 실험 결과입니다.")
    fig.key(1160, 232, GRAY, "지금", marker=True)
    fig.key(1330, 232, ORANGE, "새 규칙", marker=True)
    fig.label(81, 237, "같은 주 140분을 나누는 법", 29, bold=True, anchor="lm")
    bars = Axes(fig, (148, 302, 1500, 510), (.45, 4.55), (0, 65))
    bars.grid((), (0, 20, 40, 60), "", "52주 몸 평균 (점)")
    for i, frequency in enumerate((1, 2, 4, 7), 1):
        for offset, series, color in ((-.19, "old", GRAY), (.19, "new", ORANGE)):
            value = g2[str(frequency)][series]["body"][-1]
            x, y = bars.xy(i + offset, value)
            fig.draw.rounded_rectangle((x - 48, y, x + 48, 509), radius=6, fill=color)
            fig.label(x, y - 17, f"{value:.1f}", 21, bold=True)
        x, _ = bars.xy(i, 0)
        fig.label(x, 540, f"주 {frequency}회", 23, bold=True)
    fig.draw.line((80, 575, 1520, 575), fill=GRID, width=2)
    fig.label(81, 609, "초보 151명의 1년 성장", 29, bold=True, anchor="lm")
    line = Axes(fig, (148, 670, 1500, 813), (0, 52), (10, 45))
    line.grid((0, 4, 12, 26, 39, 52), (10, 20, 30, 40), "지나간 시간 (주)", "몸 평균 (점)")
    novice = g4["초보"]
    old_body = novice["old"]["weeklyBody"]
    new_body = novice["new"]["body"]
    line.draw_line([(0, 10), *enumerate(old_body, 1)], GRAY, width=7)
    line.draw_line([(0, 10), *enumerate(new_body, 1)], ORANGE, width=3)
    fig.label(1500, 610, f"52주 · 지금 {old_body[-1]:.2f} / 새 {new_body[-1]:.2f}점", 23, fill=GRAY, anchor="rm")
    fig.save("견줌-지금과새규칙.png")


if __name__ == "__main__":
    one_run()
    daily()
    split_tables()
    compare()
