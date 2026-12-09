"""시범: "옷을 1·3·5단계만 그렸다"고 치고 2·4단계를 계산한 그림을 진짜 2·4단계와 견준다.

실행: python tools/morph/skip_test.py [--kits '' -jacket -winter-ivory] [--persons ...]
결과: art/몸9단계/시범/시범.csv(수치), 시범/시범-<옷>-<자세>-NN.jpg(모음: 진짜2 | 계산2 || 진짜4 | 계산4)
수치: area_diff_pct = (계산 − 진짜) 몸 면적 / 시작 면적 × 100(부호 포함), alpha_iou = 알파 겹침 비율,
      rgb_mad = 두 그림 모두 불투명한 곳의 색 평균 절대 차(0~255).
계산 방식: 2단계 = 1·3단계 사이 t=0.5, 4단계 = 3·5단계 사이 t=0.5 (그림을 3장만 그릴 때 가장 단순한 규칙).
"""
import os, sys, csv, argparse
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image, ImageDraw
import morphlib as M

DST = os.path.join(M.OUT, '시범')


def load_pad(person, s, pose, kit):
    return M.load(os.path.join(M.WHOLE, M.fname(person, s, pose, kit)))


def metrics(real, fake, a0):
    ar_r, ar_f = M.body_area(real), M.body_area(fake)
    ra, fa = real[..., 3] > 0.5, fake[..., 3] > 0.5
    iou = float((ra & fa).sum()) / max(1, int((ra | fa).sum()))
    both = ra & fa
    mad = float(np.abs(real[..., :3][both] - fake[..., :3][both]).mean() * 255) if both.any() else 0.0
    return (ar_f - ar_r) / a0 * 100, iou, mad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kits', nargs='*', default=['', '-jacket', '-winter-ivory'])
    ap.add_argument('--persons', nargs='*')
    ap.add_argument('--poses', nargs='*', default=['stand', 'run'])
    ap.add_argument('--tile-h', type=int, default=300)
    a = ap.parse_args()
    people = a.persons or M.persons()
    os.makedirs(DST, exist_ok=True)
    rows, sheet = [], {}
    for p in people:
        for pose in a.poses:
            for kit in a.kits:
                try:
                    ims = [load_pad(p, s, pose, kit) for s in range(1, 6)]
                except FileNotFoundError:
                    continue
                H = ims[0].shape[0]
                W = max(i.shape[1] for i in ims)
                pad = [M.pad_to(i, H, W) for i in ims]
                a0 = M.body_area(pad[0])
                f13, f31 = M.flow(pad[0], pad[2]), M.flow(pad[2], pad[0])
                f35, f53 = M.flow(pad[2], pad[4]), M.flow(pad[4], pad[2])
                w2 = int(round((ims[0].shape[1] + ims[2].shape[1]) / 2))
                w4 = int(round((ims[2].shape[1] + ims[4].shape[1]) / 2))
                fake2 = M.crop_to(M.blend(pad[0], pad[2], f13, f31, 0.5, True), w2)
                fake4 = M.crop_to(M.blend(pad[2], pad[4], f35, f53, 0.5, True), w4)
                def area_t(lo, hi, real_i):
                    v0, v1, vr = M.body_area(pad[lo]), M.body_area(pad[hi]), M.body_area(pad[real_i])
                    return float(np.clip((vr - v0) / (v1 - v0), 0.05, 0.95)) if abs(v1 - v0) > 1e-6 else 0.5
                alt = {2: (M.blend(pad[0], pad[2], f13, f31, area_t(0, 2, 1), True)), 4: (M.blend(pad[2], pad[4], f35, f53, area_t(2, 4, 3), True))}
                for st, fake in ((2, fake2), (4, fake4)):
                    real = ims[st - 1]
                    d, iou, mad = metrics(M.pad_to(real, H, W), M.pad_to(fake, H, W), a0)
                    d2, iou2, mad2 = metrics(M.pad_to(real, H, W), alt[st], a0)
                    rows.append({'person': p, 'pose': pose, 'kit': kit or 'default', 'stage': st, 'area_diff_pct': round(d, 2),
                                 'alpha_iou': round(iou, 4), 'rgb_mad': round(mad, 2), 'area_t_area_diff_pct': round(d2, 2), 'area_t_alpha_iou': round(iou2, 4), 'area_t_rgb_mad': round(mad2, 2), 'transl_real': round(M.translucent_ratio(M.pad_to(real, H, W)), 4),
                                 'transl_fake': round(M.translucent_ratio(M.pad_to(fake, H, W)), 4)})
                th = a.tile_h
                def t(im):
                    x = Image.fromarray(M.on_white(im))
                    return x.resize((max(1, int(x.width * th / x.height)), th), Image.LANCZOS)
                tiles = [t(ims[1]), t(fake2), t(ims[3]), t(fake4)]
                r = Image.new('RGB', (sum(x.width for x in tiles) + 50, th), 'white')
                x0 = 0
                for i, x in enumerate(tiles):
                    r.paste(x, (x0, 0))
                    x0 += x.width + (30 if i == 1 else 6)
                sheet.setdefault((kit or 'default', pose), []).append((p, r))
                print(p, pose, kit or 'default', flush=True)
    with open(os.path.join(DST, '시범.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    for (kit, pose), items in sheet.items():
        for i in range(0, len(items), 6):
            chunk = items[i:i + 6]
            W = max(r.width for _, r in chunk)
            img = Image.new('RGB', (W, sum(r.height + 16 for _, r in chunk)), 'white')
            d = ImageDraw.Draw(img)
            y = 0
            for p, r in chunk:
                d.text((4, y + 1), f'{p} {pose} {kit}: 진짜2 | 계산2  ||  진짜4 | 계산4', fill=(0, 0, 0))
                img.paste(r, (0, y + 16))
                y += r.height + 16
            img.save(os.path.join(DST, f'시범-{kit}-{pose}-{i // 6 + 1:02d}.jpg'), quality=88)
    # 요약
    for kit in a.kits:
        k = kit or 'default'
        for pose in a.poses:
            rr = [r for r in rows if r['kit'] == k and r['pose'] == pose]
            if rr:
                print(k, pose, 'n', len(rr), '면적차 평균|절대| %.2f' % np.mean([abs(r['area_diff_pct']) for r in rr]), '[면적맞춤t: 면적차 %.2f IoU %.3f 색차 %.1f]' % (np.mean([abs(r['area_t_area_diff_pct']) for r in rr]), np.mean([r['area_t_alpha_iou'] for r in rr]), np.mean([r['area_t_rgb_mad'] for r in rr])), '최대 %.2f' % max(abs(r['area_diff_pct']) for r in rr),
                      'IoU 평균 %.3f' % np.mean([r['alpha_iou'] for r in rr]), '색차 평균 %.1f' % np.mean([r['rgb_mad'] for r in rr]))


if __name__ == '__main__':
    main()
