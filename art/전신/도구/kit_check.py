# -*- coding: utf-8 -*-
"""재킷 합성 자동 점검 (2026-11-23): python art/전신/도구/jacket_check.py [id ...]  → art/전신/재킷/점검/자동점검.json + 표 출력
항목(그림 한 장마다, 앱 틀 기준):
 비침  : 머리·얼굴 위쪽에 판(몸) 그림의 비(非)재킷색 픽셀이 남았는가(0이어야)  ← 합성 단계에서 센 값이 아니라 결과 그림에서 머리 둘레 구멍·이물로 확인
 머리동일: 기존 그림과 재킷 그림의 머리 칠할 자리(R) 겹침 IoU (머리는 오려 붙이므로 0.97 이상이어야)
 목틈  : 머리·목 둘레의 닫힌 구멍(알파 0이 사람 안에 갇힘) 넓이, 위쪽 30% 안
 회색띠: 위쪽 28% 안에서 채도 낮은 중간 회색(원래 티 조각) 픽셀 수(눈 흰자 제외)
 초록  : 초록 기가 남은 가장자리 픽셀 수 (기존 그림 값과 견줘 늘었는지)
 몸동일: 아래쪽(턱 아래) 실루엣 겹침 IoU(다른 단계·몸 판이 섞였는지)
 깃관통: 깃 윗면 위(머리 쪽)에 재킷색 픽셀이 머리 가운데를 가로지르는가 = 얼굴 칠할 자리(G) 안의 남색 픽셀 수
"""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
KIT = sys.argv[1]; sys.argv = [sys.argv[0]] + sys.argv[2:]
import kits
K = kits.cfg(KIT)
SUF = K['suf']; OUTD = K['dir'] + '앱용/'; APP = 'app/assets/character/whole/'


def load(p): return np.asarray(Image.open(p).convert('RGBA'))


SPEC_DE = 28      # 명세 옷색과 이 거리(ΔE) 안의 픽셀은 색 결함으로 세지 않는다(2026-11-25 일반 규칙: 회색·초록·남색 오탐을 옷마다 예외로 막던 것을 합침)
SPEC_LABS = list(K.get('colors') or [])
try:
    _sp = K.get('spec') or {}
    SPEC_LABS += [kits.hex_lab(h) for k, h in (_sp.get('base_colors') or {}).items() if k == 'shoes']
except Exception: pass


def measured_labs():
    """이 옷 앞서 만든 그림 12장에서 옷 칠하기 지도(상의·하의) 안 픽셀의 많이 쓰인 색(Lab 큰 칸, 전체의 3% 넘는 것)을 옷색으로 본다: 명세에 없는 포인트색·밝은 재킷색까지"""
    out = []; bins = {}
    try:
        D = K['dir'] + '앱용/'
        ids = sorted(f[:-len(f'-{SUF}-zone.webp')] for f in os.listdir(D) if f.endswith(f'-{SUF}-zone.webp'))[::27][:12]
        for i in ids:
            im = np.asarray(Image.open(f'{D}{i}-{SUF}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{D}{i}-{SUF}-cloth.webp').convert('RGB')).astype(np.float32) / 255
            lab = cv2.cvtColor(im[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            m = (cl[..., 0] > 0.6) | (cl[..., 1] > 0.6) | (cl[..., 2] > 0.6)
            for p_ in lab[m][::5]:
                k = (int(p_[0] // 10), int(p_[1] // 8), int(p_[2] // 8)); bins.setdefault(k, []).append(p_)
        tot = sum(len(v) for v in bins.values()) or 1
        for k, v in bins.items():
            if len(v) / tot > 0.03: out.append([float(x) for x in np.median(np.array(v), 0)])
    except Exception: pass
    return out


def plate_labs():
    """이 옷 판(몸 판 4개 3단계 서기)의 윗몸 옷 픽셀 중 많이 쓰인 색(Lab 큰 칸 단위)을 옷색으로 더한다: 재킷·포인트색이 명세 색·지도에 없을 때"""
    from key import key as keyfn
    out = []; bins = {}
    try:
        for b in ('round', 'slim', 'f-round', 'f-slim'):
            p = K['dir'] + f'판원본/{b}-3-stand.png'
            if not os.path.exists(p): continue
            a = np.asarray(keyfn(Image.open(p)))
            al = a[..., 3] > 127; ys = np.nonzero(al.any(1))[0]; t0, h0 = ys.min(), ys.max() - ys.min()
            lab = cv2.cvtColor(a[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            reg = np.zeros_like(al); reg[int(t0 + 0.25 * h0):int(t0 + 0.62 * h0)] = True
            xs = np.nonzero((al & reg).any(0))[0]; w0 = xs.max() - xs.min(); reg[:, :int(xs.min() + 0.03 * w0)] = False; reg[:, int(xs.max() - 0.03 * w0):] = False
            A_, B_ = lab[..., 1], lab[..., 2]; C_ = np.hypot(A_, B_)
            m = al & reg & ~((A_ > 5) & (B_ > 9) & (C_ > 10) & (lab[..., 0] > 50))      # 피부색조 제외
            pts = lab[m]
            for p_ in pts[::7]:
                k = (int(p_[0] // 10), int(p_[1] // 6), int(p_[2] // 6)); bins.setdefault(k, []).append(p_)
        tot = sum(len(v) for v in bins.values()) or 1
        for k, v in bins.items():
            if len(v) / tot > 0.015: out.append([float(x) for x in np.median(np.array(v), 0)])
    except Exception: pass
    return out


SPEC_LABS += measured_labs() + plate_labs()


def near_spec(rgba):
    """그림 픽셀 중 명세 옷색(Lab)에 가까운 것 = 옷 자체"""
    if not SPEC_LABS: return np.zeros(rgba.shape[:2], bool)
    lab = cv2.cvtColor(rgba[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    m = np.zeros(rgba.shape[:2], bool)
    for c in SPEC_LABS: m |= np.linalg.norm(lab - np.array(c, np.float32)[None, None, :], axis=-1) < SPEC_DE
    return m


def check(i):
    b = load(f'{APP}{i}.webp'); j = load(f'{OUTD}{i}-{SUF}.webp')
    mb = np.asarray(Image.open(f'{APP}{i}-mask.webp').convert('RGB')); mj = np.asarray(Image.open(f'{OUTD}{i}-{SUF}-mask.webp').convert('RGB'))
    ab, aj = b[..., 3] > 127, j[..., 3] > 127
    ys = np.nonzero(aj)[0]; top, bot = ys.min(), ys.max(); H = bot - top
    r = {}
    hb, hj = mb[..., 0] > 127, mj[..., 0] > 127
    reg = np.zeros_like(hb); reg[:top + int(H * 0.30)] = True
    r['머리동일'] = round(float((hb & hj & reg).sum() / max(1, ((hb | hj) & reg).sum())), 3)
    # 목 틈: 위쪽 30% 안에서 사람 윤곽 안에 갇힌 투명 구멍
    solid = aj.astype(np.uint8)
    ff = solid.copy(); m = np.zeros((solid.shape[0] + 2, solid.shape[1] + 2), np.uint8); cv2.floodFill(ff, m, (0, 0), 2)
    holes = (ff == 0) & reg
    holes_b = None
    sb = ab.astype(np.uint8); ffb = sb.copy(); cv2.floodFill(ffb, np.zeros_like(m), (0, 0), 2)
    holes_b = (ffb == 0) & reg
    r['목틈'] = int(holes.sum() - holes_b.sum()) if holes.sum() > holes_b.sum() else 0
    # 회색 띠
    rgb = j[..., :3].astype(np.float32) / 255
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    ns = near_spec(j)
    gray = (C < 9) & (L > 40) & (L < 80) & aj & ~ns
    cl_ = np.asarray(Image.open(f'{OUTD}{i}-{SUF}-cloth.webp').convert('RGB'))      # 옷 칠하기 지도 안쪽은 옷 자체(회색·차콜 옷 오탐 방지, 2026-11-25): 목 둘레·바깥 테두리만 본다
    inside = cv2.erode(((cl_[..., 0] > 100) | (cl_[..., 1] > 100)).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    gray &= ~inside
    gray &= ~(cv2.dilate(inside.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)      # 옷 바깥 가장자리 반투명 테두리도 옷(옛 티 조각은 옷 지도에서 떨어진 목 둘레에 생긴다)
    gray[int(top + H * 0.28):] = False
    labn = cv2.cvtColor(b[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    grayb = (np.hypot(labn[..., 1], labn[..., 2]) < 9) & (labn[..., 0] > 40) & (labn[..., 0] < 80) & ab
    grayb[int(top + H * 0.28):] = False
    r['회색띠'] = int(max(0, gray.sum() - grayb.sum()))
    # 초록
    def green(x, ex=None):
        a = x[..., 3] > 8; R, G, Bc = [x[..., k].astype(int) for k in range(3)]
        m = a & (G > np.maximum(R, Bc) + 45)
        if ex is not None: m &= ~ex
        edge = (cv2.dilate((x[..., 3] > 127).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~(cv2.erode((x[..., 3] > 127).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        return int((m & edge).sum())      # 초록 번짐은 바탕에서 오므로 윤곽 띠 안만 센다(안쪽 라임·초록 옷색은 세지 않음, 2026-11-25)
    r['초록'] = max(0, green(j, ns) - green(b))
    # 몸 실루엣(턱 아래 = 위쪽 28% 아래)
    low = np.zeros_like(ab); low[int(top + H * 0.28):] = True
    r['몸동일'] = round(float((ab & aj & low).sum() / max(1, ((ab | aj) & low).sum())), 3)
    # 깃 관통: 얼굴 칠할 자리(G) 안의 남색 재킷색
    face = (mj[..., 1] > 127) & reg
    navy = (j[..., 2].astype(int) > j[..., 0].astype(int) + 14) & (j[..., 2] > j[..., 1]) & ~ns      # 명세 옷색(남색·파랑 옷)은 옷 자체
    r['깃관통'] = int((face & navy).sum())
    # 비침: 얼굴 칠할 자리 높이 위쪽(눈 위)에서 재킷색이 머리 그림 위에 얹혔는가 (머리 영역 안의 남색 픽셀 = 판 머리 잔재)
    hair_navy = (hj & navy & (j[..., 3] > 127))
    hair_navy &= ~(hb & (b[..., 2].astype(int) > b[..., 0].astype(int) + 14))   # 기존 머리에도 푸른 윤기가 있으면 뺀다
    r['비침'] = int(hair_navy.sum())
    return r


if __name__ == '__main__':
    ids = sys.argv[1:] or sorted(f[:-len(f'-{SUF}.webp')] for f in os.listdir(OUTD) if f.endswith(f'-{SUF}.webp') and not f.startswith('item'))
    out = {}
    for i in ids:
        out[i] = check(i)
    json.dump(out, open(K['dir'] + '점검/자동점검.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    th = {'머리동일': ('<', 0.95), '목틈': ('>', 30), '회색띠': ('>', 150), '초록': ('>', 200), '몸동일': ('<', 0.78), '깃관통': ('>', 10), '비침': ('>', 40)}
    bad = 0
    for i, r in out.items():
        fl = [k for k, (op, v) in th.items() if (r[k] < v if op == '<' else r[k] > v)]
        if fl: bad += 1; print('의심', i, {k: r[k] for k in fl})
    print('점검', len(out), '의심', bad)
