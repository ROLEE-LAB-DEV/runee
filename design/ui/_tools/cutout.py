# 시안용 캐릭터·아이템 그림의 배경(복숭아색)을 지워 투명 PNG로 만든다.
# 시안 전용 임시 그림이다. 정식 캐릭터 그림은 캐릭터 방이 만든다.
# 사용: python design/ui/_tools/cutout.py <원본> <저장할 파일> [높이]
import sys
import cv2
import numpy as np
from PIL import Image


def cutout(src, dst, height=640):
    pil = Image.open(src).convert('RGB')
    img = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)
    h, w = img.shape[:2]
    # 1) 가장자리 색과 비슷한 곳 = 확실한 배경 후보
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    border = np.concatenate([lab[:6].reshape(-1, 3), lab[-6:].reshape(-1, 3), lab[:, :6].reshape(-1, 3), lab[:, -6:].reshape(-1, 3)])
    # 배경이 위아래로 조금씩 다르므로 줄마다 기준색을 잡는다 (좌우 가장자리 평균)
    row_ref = (lab[:, :12].mean(axis=1) + lab[:, -12:].mean(axis=1)) / 2  # (h,3)
    dist = np.linalg.norm(lab - row_ref[:, None, :], axis=2)
    mask = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    mask[dist < 7] = cv2.GC_PR_BGD
    mask[dist < 3.5] = cv2.GC_BGD
    mask[dist > 30] = cv2.GC_FGD
    m = 8
    mask[:m, :] = cv2.GC_BGD; mask[-m:, :] = cv2.GC_BGD; mask[:, :m] = cv2.GC_BGD; mask[:, -m:] = cv2.GC_BGD
    bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # 가장 큰 덩어리 + 그 근처만 남긴다
    n, lab_cc, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    if n > 1:
        keep = np.zeros_like(fg)
        areas = stats[1:, cv2.CC_STAT_AREA]
        big = areas.max()
        for i, a in enumerate(areas, start=1):
            if a > big * 0.02:
                keep[lab_cc == i] = 255
        fg = keep
    # 구멍 메우기 (팔과 몸 사이 같은 진짜 구멍은 배경색이면 다시 비운다)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    hole_bg = (dist < 5) & (fg > 0)
    inner = cv2.erode(fg, np.ones((25, 25), np.uint8))
    fg[hole_bg & (inner == 0)] = 0
    # 가장자리 부드럽게
    alpha = cv2.GaussianBlur(fg, (5, 5), 0)
    rgba = np.dstack([np.array(pil), alpha])
    out = Image.fromarray(rgba, 'RGBA')
    bbox = out.getbbox()
    out = out.crop(bbox)
    if height and out.height > height:
        out = out.resize((round(out.width * height / out.height), height), Image.LANCZOS)
    out.save(dst, optimize=True)
    return out.size


if __name__ == '__main__':
    print(cutout(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 640))
