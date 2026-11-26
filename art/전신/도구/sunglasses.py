# -*- coding: utf-8 -*-
"""선글라스 (2026-11-25): 기존 안경 덧그림(<id>-glasses.webp, 얼굴 조각)에서 테를 찾아(기본 그림과의 차이) 테 색을 바꾸고 렌즈(테 고리 안쪽)를 어두운 렌즈로 칠한다.
  python art/전신/도구/sunglasses.py make <키> <테 #hex> <렌즈 #hex> <렌즈 농도 0~1> [id ...]   → 공장/소품/<키>/앱용/<id>-<키>.webp (안경 조각과 같은 크기)
  python art/전신/도구/sunglasses.py sheet <키> <옷키|basic> <출력.jpg> <id ...>
앱 쪽: 안경 덧그림과 같은 자리 상자(whole-data.js GLASSES[id])에 그린다. 선글라스를 끼면 원래 안경 덧그림 대신 이것을 쓴다."""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

W = 'app/assets/character/whole/'
F = 'art/전신/공장/소품/'


def boxes():
    t = open('app/character/whole-data.js', encoding='utf-8').read()
    return json.loads(t.split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])


def hexrgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def make_one(i, box, frame, lens, dens):
    g = np.asarray(Image.open(f'{W}{i}-glasses.webp').convert('RGBA')).astype(np.float32)
    base = np.asarray(Image.open(f'{W}{i}.webp').convert('RGBA')).astype(np.float32)
    x, y = int(round(box[0])), int(round(box[1])); h, w = g.shape[:2]
    b = base[y:y + h, x:x + w, :3]
    if b.shape[:2] != (h, w): b = np.pad(b, ((0, h - b.shape[0]), (0, w - b.shape[1]), (0, 0)), mode='edge')
    diff = np.abs(g[..., :3] - b).max(-1)
    fr = (diff > 28) & (g[..., 3] > 100)
    lab = cv2.cvtColor(np.clip(g[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
    fr &= lab[..., 0] < 150                      # 테는 피부보다 어둡다
    fr = cv2.morphologyEx(fr.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    # 렌즈 = 테가 닫는 구멍(테 고리 안쪽). 안 닫히면 닫기 커널을 키워 가며 찾는다
    lens_m = np.zeros((h, w), np.float32)
    lens_m = np.zeros((h, w), np.float32)
    for ks in (1, 3, 5, 7, 9, 11, 13, 15):
        frc = cv2.morphologyEx(fr, cv2.MORPH_CLOSE, np.ones((ks, ks), np.uint8)) if ks > 1 else fr
        n, lb, st, _ = cv2.connectedComponentsWithStats((frc == 0).astype(np.uint8), 4)
        cand = np.zeros((h, w), np.float32); cnt = 0; cxs = []
        for k in range(1, n):
            x0, y0, ww, hh, ar = st[k]
            touches = x0 == 0 or y0 == 0 or x0 + ww >= w or y0 + hh >= h
            if not touches and 150 < ar < 0.2 * h * w: cand[lb == k] = 1; cnt += 1; cxs.append(x0 + ww / 2)
        if cnt >= 2 and max(cxs) - min(cxs) > 0.15 * w: lens_m = cand; break
    if False and lens_m.sum() < 300:      # 보강(볼록껍질·타원)은 눈썹을 덮어 꺼 둠(2026-11-25). 못 찾은 것은 목록으로 남긴다
        # 끝내 못 찾으면: 테 덩어리 상자에서 양끝 20%(다리)를 빼고 가운데 60%에 타원 렌즈 둘
        frc = cv2.morphologyEx(fr, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        n2, l2, s2, _ = cv2.connectedComponentsWithStats(frc, 8)
        if n2 > 1:
            k2 = 1 + int(np.argmax(s2[1:, cv2.CC_STAT_AREA])); x0, y0, ww, hh = s2[k2, :4]
            ys_, xs_ = np.nonzero((l2 == k2) & (fr > 0))
            lo, hi = x0 + 0.15 * ww, x0 + 0.85 * ww; keep = (xs_ >= lo) & (xs_ <= hi); xs_, ys_ = xs_[keep], ys_[keep]
            ell = np.zeros((h, w), np.uint8)
            if len(xs_) > 40:
                mid = np.median(xs_); gap = 0.04 * ww
                for side in (xs_ < mid - gap, xs_ > mid + gap):
                    if side.sum() < 20: continue
                    pts = np.stack([xs_[side], ys_[side]], 1).astype(np.int32); hull = cv2.convexHull(pts)
                    cv2.fillConvexPoly(ell, hull, 1)
                ell = cv2.erode(ell, np.ones((3, 3), np.uint8))
            lens_m = np.maximum(lens_m, ell.astype(np.float32))
    lens_m = cv2.dilate(lens_m, np.ones((3, 3), np.uint8))
    lens_a = cv2.GaussianBlur(lens_m, (3, 3), 0.8) * dens
    out = g.copy()
    fa = cv2.GaussianBlur(fr.astype(np.float32), (3, 3), 0.6)[..., None]
    out[..., :3] = out[..., :3] * (1 - lens_a[..., None]) + hexrgb(lens) * lens_a[..., None]
    shade = np.clip(g[..., :3].mean(-1, keepdims=True) / 140, 0.5, 1.2)         # 테 명암은 남긴다
    out[..., :3] = out[..., :3] * (1 - fa) + hexrgb(frame)[None, None, :] * shade * fa
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA'), int(fr.sum()), int(lens_m.sum())


def main():
    cmd = sys.argv[1]; G = boxes()
    if cmd == 'make':
        key, frame, lens, dens = sys.argv[2], sys.argv[3], sys.argv[4], float(sys.argv[5])
        ids = sys.argv[6:] or sorted(G); out = F + f'{key}/앱용/'; os.makedirs(out, exist_ok=True); bad = []
        for i in ids:
            im, nf, nl = make_one(i, G[i], frame, lens, dens)
            if nf < 80 or nl < 300: bad.append((i, nf, nl))
            im.save(f'{out}{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6)
        json.dump(G, open(F + f'{key}/자리.json', 'w'), separators=(',', ':')); json.dump([b[0] for b in bad], open(F + f'{key}/렌즈없음.json', 'w'), ensure_ascii=False)
        print(key, len(ids), '테·렌즈 못 찾은 것', len(bad), bad[:6]); return
    if cmd == 'sheet':
        key, kit, outp = sys.argv[2], sys.argv[3], sys.argv[4]; tiles = []
        import kits
        for i in sys.argv[5:]:
            p = f'{W}{i}.webp' if kit == 'basic' else f'{kits.cfg(kit)["dir"]}앱용/{i}-{kit}.webp'
            base = Image.open(p).convert('RGBA'); gl = Image.open(f'{F}{key}/앱용/{i}-{key}.webp').convert('RGBA')
            x, y = int(round(G[i][0])), int(round(G[i][1])); base.alpha_composite(gl, (x, y))
            bg = Image.new('RGBA', base.size, (214, 218, 224, 255)); bg.alpha_composite(base)
            tiles.append(bg.convert('RGB').crop((max(0, x - 60), max(0, y - 120), x + 220, y + 250)))
        c = Image.new('RGB', (sum(t.width for t in tiles), max(t.height for t in tiles)), 'white'); xx = 0
        for t in tiles: c.paste(t, (xx, 0)); xx += t.width
        c.save(outp, quality=88); print('모음', outp)


if __name__ == '__main__':
    main()
