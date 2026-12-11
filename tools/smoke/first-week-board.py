# 첫 주 걷기 전·후 비교판(2026-12-11). 긴 변 1024px 이하 JPEG.
# 사용: python -I tools/smoke/first-week-board.py <그림 폴더>
import os, sys
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]
font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 15)
small = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 13)

def find(folder, part):
    for f in sorted(os.listdir(os.path.join(root, folder))):
        if part in f and f.endswith('.jpg'):
            return os.path.join(root, folder, f)
    raise SystemExit(f'못 찾음: {folder}/{part}')

def board(name, title, cells):
    w, lab = 240, 40
    h = int(w * 915 / 412)
    sheet = Image.new('RGB', (len(cells) * (w + 10) + 10, h + lab + 46), (236, 236, 236))
    d = ImageDraw.Draw(sheet)
    d.text((10, 8), title, fill=(20, 20, 20), font=font)
    for i, (label, folder, part) in enumerate(cells):
        x = 10 + i * (w + 10)
        d.text((x, 34), label, fill=(30, 30, 30), font=small)
        sheet.paste(Image.open(find(folder, part)).convert('RGB').resize((w, h)), (x, 34 + lab))
    sheet.thumbnail((1024, 1024))
    out = os.path.join(root, name)
    sheet.save(out, quality=85)
    print(out, sheet.size)

board('전후-1-첫날홈.jpg', '첫날 홈(한 번도 안 뛴 사람·반영 전) — 전: 리그·여유·대결까지 / 후: 가볍게, "0.0점" 대신 첫 기록 안내', [
    ('나 1일 전', '나-전', '-1일-첫홈-1'), ('나 1일 전(아래)', '나-전', '-1일-첫홈-2'),
    ('나 1일 후', '나-후', '-1일-첫홈-1'), ('나 1일 후(아래)', '나-후', '-1일-첫홈-2')])
board('전후-2-워치가져오기.jpg', '워치 기록 가져오기 — 전: 조용히 반영, 어제 기록이 그대로 / 후: 새 기록 → 결과 장면', [
    ('가 2일 전: 가져온 뒤', '가-전', '-2일-가져온뒤-지금화면-1'), ('가 2일 후: 가져온 뒤', '가-후', '-2일-가져온뒤.jpg'),
    ('가 2일 후: 결과 장면', '가-후', '-2일-둘째달리기결과-창1-1'), ('가 2일 후: 결과 끝(만남)', '가-후', '-2일-둘째달리기결과-창1-2')])
board('전후-3-나의첫달리기.jpg', '나(사흘 쉬고 첫 달리기) — 전: 2단계가 아무 장면 없이 / 후: 처음↔지금 장면', [
    ('나 4일 전: 뛴 뒤 홈', '나-전', '-4일-홈-뛴뒤-1'), ('나 4일 후: 가져온 뒤', '나-후', '-4일-가져온뒤.jpg'),
    ('나 4일 후: 2단계 장면', '나-후', '-4일-첫달리기결과-창1-1'), ('나 4일 후: 장면 아래', '나-후', '-4일-첫달리기결과-창1-2')])
board('전후-4-첫결과창.jpg', '가 첫 달리기 결과 창(홈) — 전: 제목 없음·여유 100%→100% / 후: "5.1km, 잘 달렸어요"·"아직 넉넉해요"', [
    ('가 1일 전', '가-전', '-1일-첫달리기결과-창1-1'), ('가 1일 전(아래)', '가-전', '-1일-첫달리기결과-창1-2'),
    ('가 1일 후', '가-후', '-1일-첫달리기결과-창1-1'), ('가 1일 후(아래)', '가-후', '-1일-첫달리기결과-창1-2')])
board('후-5-목표첫달성.jpg', '가 4일(주간 목표 처음 채움) — 결과 장면 → 만남 창(한 번만) → 숨은 배지 / 7일 목표 화면', [
    ('4일 결과 장면', '가-후', '-4일-셋째달리기결과-창1-1'), ('4일 만남 창', '가-후', '-4일-셋째달리기결과-창2'),
    ('4일 숨은 배지', '가-후', '-4일-홈창-창1'), ('7일 주간 목표', '가-후', '-7일-주간목표-1')])
board('후-6-7일알림.jpg', '가 7일(넷째 달리기, 8.2km) — 첫 2주라 알림 창 없이 결과 장면, 알림은 아래 조용한 줄로(12-11 후속)', [
    ('7일 결과 장면', '가-후', '-7일-넷째달리기결과-창1-1'), ('7일 결과 아래(알림 줄)', '가-후', '-7일-넷째달리기결과-창1-2'),
    ('7일 뛴 뒤 홈', '가-후', '-7일-홈-뛴뒤-1'), ('7일 선물함', '가-후', '-7일-선물함-1')])
