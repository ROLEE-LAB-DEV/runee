"""9단계(L1~L9) 그림 묶음 만들기.

실행: python tools/morph/build.py [--person f-round-bob ...] [--out art/몸9단계/out] [--rows art/몸9단계/rows]
  - 인물 하나씩 처리한다(메모리 여유가 적은 PC). 같은 입력이면 같은 출력.
  - 계획은 art/몸9단계/levels.json(measure.py가 만든다)의 plans[stand|run].levels.
  - 한 (인물, 자세, 옷) 묶음에서 기준 쌍의 흐름을 한 번 구하고, 본 그림과 겹 그림(cloth·mask·zone)에 똑같이 쓴다.
  - 머리 소품(headwear)은 같은 자세 기본 옷 묶음의 흐름을 빌려 쓴다(소품 그림만으로는 흐름을 못 구한다).
  - t가 0이면(기준 그림 그대로) 원본 파일을 이름만 바꿔 복사한다. L1·L9가 그렇다.
  - 안경 덧그림(-glasses)은 t<0.5면 앞 기준, 아니면 뒤 기준의 그림을 쓴다(자리는 glasses.json에).
  - 작은 그림(-s)은 계산한 본 그림을 3분의 1로 줄여 만든다.
  - 자동 검사에 걸리면 t를 가까운 기준 쪽으로 당기고(0.6배, 0.35배), 그래도 걸리면 가장 가까운 기준 그림으로 대체한다.
"""
import os, sys, json, shutil, argparse, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
import morphlib as M

# 자동 검사 문턱 (art/몸9단계/README.md에 까닭을 적었다)
TR_EXCESS = 0.05      # 반투명 화소 비율이 두 기준 중 큰 쪽보다 이만큼(절대값) 넘으면 밑단 겹침 의심
AREA_TOL = 0.004      # 면적이 두 기준 사이를 이 비율(시작 면적 대비)만큼 벗어나도 봐준다
MASK_EXCESS = 0.02    # 겹 그림이 본 그림 알파 밖으로 번진 비율의 늘어난 양
PULLS = [1.0, 0.6, 0.35]


def exists_all(person, pose, kit, part, stages=range(1, 6)):
    return all(os.path.exists(os.path.join(M.WHOLE, M.fname(person, s, pose, kit, part))) for s in stages)


def mask_leak(main, ov):
    """겹 그림(mask/zone/cloth)이 본 그림 알파 밖에 있는 비율."""
    cov = ov.max(axis=2) > 0.5
    n = max(1, int(cov.sum()))
    return float((cov & (main[..., 3] < 0.2)).sum()) / n


class Group:
    """한 (인물, 자세, 옷) 묶음: 5단계 본 그림과 겹 그림, 흐름 캐시."""

    def __init__(self, person, pose, kit):
        self.person, self.pose, self.kit = person, pose, kit
        self.main = [M.load(os.path.join(M.WHOLE, M.fname(person, s, pose, kit))) for s in range(1, 6)]
        self.w = [m.shape[1] for m in self.main]
        self.H = self.main[0].shape[0]
        self.W = max(self.w)
        self.pad = [M.pad_to(m, self.H, self.W) for m in self.main]
        self.area = [M.body_area(m) for m in self.pad]
        self.tr = [M.translucent_ratio(m) for m in self.pad]
        self.flows = {}
        self.parts = [pt for pt in ('-cloth', '-mask', '-zone') if exists_all(person, pose, kit, pt)]
        self._part = {}
        self._leak = {}

    def flow(self, a, b):   # a, b: 1..5
        k = (a, b)
        if k not in self.flows:
            self.flows[k] = M.flow(self.pad[a - 1], self.pad[b - 1])
        return self.flows[k]

    def width(self, a, b, t):
        return int(round(self.w[a - 1] * (1 - t) + self.w[b - 1] * t))

    def part_img(self, a, part):
        k = (a, part)
        if k not in self._part:
            self._part[k] = M.pad_to(M.load(os.path.join(M.WHOLE, M.fname(self.person, a, self.pose, self.kit, part)), rgba=False), self.H, self.W)
        return self._part[k]

    def leak_of(self, a, part):
        k = (a, part)
        if k not in self._leak:
            self._leak[k] = mask_leak(self.pad[a - 1], self.part_img(a, part))
        return self._leak[k]

    def mid_main(self, a, b, t):
        out = M.blend(self.pad[a - 1], self.pad[b - 1], self.flow(a, b), self.flow(b, a), t, True)
        return M.crop_to(out, self.width(a, b, t))

    def mid_part(self, a, b, t, part):
        out = M.blend(self.part_img(a, part), self.part_img(b, part), self.flow(a, b), self.flow(b, a), t, False)
        return M.crop_to(out, self.width(a, b, t))

    def judge(self, a, b, t, img):
        """검사. (걸린 이유 목록, 측정값) — img는 가로를 자르기 전 틀이 아니라 잘린 그림."""
        full = M.pad_to(img, self.H, self.W)
        ar = M.body_area(full)
        lo, hi = sorted((self.area[a - 1], self.area[b - 1]))
        tol = AREA_TOL * self.area[0]
        trr = M.translucent_ratio(full)
        trb = max(self.tr[a - 1], self.tr[b - 1])
        why = []
        if ar < lo - tol or ar > hi + tol:
            why.append('면적순서')
        if trr - trb > TR_EXCESS:
            why.append('반투명늘음')
        edge = float((img[:, :3, 3] > 0.1).sum() + (img[:, -3:, 3] > 0.1).sum())
        if edge > 0:
            why.append('가장자리잘림')
        return why, {'area': ar, 'area_a': self.area[a - 1], 'area_b': self.area[b - 1], 'transl': trr, 'transl_base': trb}


def copy_src(person, stage, pose, kit, part, dst):
    src = os.path.join(M.WHOLE, M.fname(person, stage, pose, kit, part))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)


def small_of(main_img):
    h = 360
    w = max(1, main_img.shape[1] // 3)   # 원본 -s는 본 그림 너비 // 3, 높이 360(라이브러리 LANCZOS로 줄이면 알파가 원본과 똑같다)
    im = Image.fromarray(np.clip(np.rint(main_img * 255), 0, 255).astype(np.uint8), 'RGBA')
    return im.resize((w, h), Image.LANCZOS)


def process_person(person, plans, out_dir, rows, pool):
    pmap = plans['pose_to_plan']
    glasses_log = {}
    futs = []
    for pose in M.POSES:
        plan = plans['plans'][pmap[pose]]['levels']
        for kit in M.KITS:
            if not exists_all(person, pose, kit, ''):
                continue
            g = Group(person, pose, kit)
            # 실제로 쓴 (a,b,t)를 L마다 정한다(검사에 걸리면 당김·대체)
            for lv in plan:
                L, a, b, t = lv['L'], lv['a'], lv['b'], lv['t']
                base = f'{person}-L{L}-{pose}{kit}'
                action, used_t, used_a, used_b, why_first, meas = '계산', t, a, b, [], {}
                if t == 0.0:
                    action = '기준그대로'
                    img = None
                else:
                    ok = False
                    for f in PULLS:
                        tt = round(t * f, 3) if t <= 0.5 else round(1 - (1 - t) * f, 3)   # 가까운 기준 쪽으로 당긴다
                        img = g.mid_main(a, b, tt)
                        why, meas = g.judge(a, b, tt, img)
                        if f == PULLS[0]:
                            why_first = why
                        if not why:
                            ok = True
                            used_t = tt
                            if f != 1.0:
                                action = f'당김x{f}'
                            break
                    if not ok:
                        near = a if t < 0.5 else b
                        action = f'대체(기준{near})'
                        used_a = used_b = near
                        used_t = 0.0
                        img = None
                # 쓰기
                if used_t == 0.0 or used_a == used_b:
                    st = used_a
                    copy_src(person, st, pose, kit, '', os.path.join(out_dir, 'whole', base + '.webp'))
                    for pt in g.parts:
                        copy_src(person, st, pose, kit, pt, os.path.join(out_dir, 'whole', base + pt + '.webp'))
                    full_main = g.main[st - 1]
                    meas = meas or {'area': g.area[st - 1], 'area_a': g.area[st - 1], 'area_b': g.area[st - 1],
                                    'transl': g.tr[st - 1], 'transl_base': g.tr[st - 1]}
                    leak = {pt: g.leak_of(st, pt) for pt in g.parts}
                else:
                    futs.append(M.save_webp(img, os.path.join(out_dir, 'whole', base + '.webp'), 91, pool))
                    full_main = img
                    leak = {}
                    for pt in g.parts:
                        ov = g.mid_part(used_a, used_b, used_t, pt)
                        futs.append(M.save_webp(ov, os.path.join(out_dir, 'whole', base + pt + '.webp'), 95, pool))
                        leak[pt] = mask_leak(img, ov)
                # 작은 그림(-s): 기본 옷만 있다
                if kit == '' and exists_all(person, 1, pose, '', '-s') and exists_all(person, 5, pose, '', '-s'):
                    sm = small_of(full_main)
                    futs.append(pool.submit(M._write, sm, os.path.join(out_dir, 'whole', base + '-s.webp'), 90))
                # 안경 덧그림(자리는 glasses.json에서 따로): 가까운 기준의 그림을 복사한다
                near = used_a if (used_t < 0.5) else used_b
                far = used_b if near == used_a else used_a
                for st in (near, far):
                    src = os.path.join(M.WHOLE, M.fname(person, st, pose, kit, '-glasses'))
                    if os.path.exists(src):
                        shutil.copyfile(src, os.path.join(out_dir, 'whole', base + '-glasses.webp'))
                        glasses_log[base] = {'sprite_from_stage': st, 'a': used_a, 'b': used_b, 't': used_t}
                        break
                # 반투명·면적·겹 그림 어긋남 (기준 그림들과 견줌)
                leak_base = {}
                for pt in g.parts:
                    leak_base[pt] = max(g.leak_of(a, pt), g.leak_of(b, pt))
                leak_flag = [pt for pt in g.parts if leak[pt] - leak_base[pt] > MASK_EXCESS]
                rows.append({
                    'person': person, 'pose': pose, 'kit': kit or 'default', 'L': L, 'a': a, 'b': b, 't_plan': t,
                    'used_a': used_a, 'used_b': used_b, 't_used': used_t, 'action': action,
                    'first_flags': '|'.join(why_first), **{k: round(v, 4) for k, v in meas.items()},
                    'leak_mask': round(leak.get('-mask', -1), 4), 'leak_zone': round(leak.get('-zone', -1), 4), 'leak_cloth': round(leak.get('-cloth', -1), 4),
                    'leak_base_max': round(max(leak_base.values()) if leak_base else -1, 4), 'leak_flag': '|'.join(leak_flag),
                })
            # 머리 소품: 기본 옷 묶음의 흐름을 빌려 쓴다(stand·run만)
            if kit == '' and pose in ('stand', 'run'):
                for hat in ('beanie-ivory', 'cap-black', 'cap-cream'):
                    srcs = [os.path.join(M.HEAD, f'{person}-{s}-{pose}-{hat}.webp') for s in range(1, 6)]
                    if not all(os.path.exists(p) for p in srcs):
                        continue
                    cache = {}
                    for lv in plan:
                        L = lv['L']
                        r = [x for x in rows if x['person'] == person and x['pose'] == pose and x['kit'] == 'default' and x['L'] == L][0]
                        dst = os.path.join(out_dir, 'headwear', f'{person}-L{L}-{pose}-{hat}.webp')
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        if r['used_a'] == r['used_b'] or r['t_used'] == 0.0:
                            shutil.copyfile(srcs[r['used_a'] - 1], dst)
                            continue
                        a, b, t = r['used_a'], r['used_b'], r['t_used']
                        for s in (a, b):
                            if s not in cache:
                                cache[s] = M.pad_to(M.load(srcs[s - 1]), g.H, g.W)
                        out = M.blend(cache[a], cache[b], g.flow(a, b), g.flow(b, a), t, True)
                        futs.append(M.save_webp(M.crop_to(out, g.width(a, b, t)), dst, 91, pool))
            del g
            for f in futs:
                f.result()
            futs.clear()
    return glasses_log


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--person', nargs='*')
    ap.add_argument('--out', default=os.path.join(M.OUT, 'out'))
    ap.add_argument('--rows', default=os.path.join(M.OUT, 'rows'))
    args = ap.parse_args()
    levels = json.load(open(os.path.join(M.OUT, 'levels.json'), encoding='utf-8'))['persons']
    people = args.person or M.persons()
    os.makedirs(args.rows, exist_ok=True)
    pool = ThreadPoolExecutor(3)
    for p in people:
        t0 = time.time()
        rows = []
        glog = process_person(p, levels[p], args.out, rows, pool)
        with open(os.path.join(args.rows, p + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'rows': rows, 'glasses': glog}, f, ensure_ascii=False)
        print(f'{p}: {len(rows)}행, {time.time() - t0:.0f}초', flush=True)


if __name__ == '__main__':
    main()
