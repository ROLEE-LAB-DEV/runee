"""몸 9단계 그림 계산 공용 함수 (2026-12-09).

원리: 이웃 기준 그림(a, b) 사이의 움직임(OpenCV DIS 광학 흐름)을 구해 두 그림을 서로 쪽으로 휘어 t만큼 섞는다.
AI 그림 생성은 쓰지 않는다. 같은 입력이면 같은 출력(난수 없음, 스레드 1개 고정).

겹 그림(cloth·mask·zone)은 본 그림에서 구한 흐름을 똑같이 쓴다(어긋나면 색 바꾸기가 깨진다).
mask·zone·cloth는 R·G·B 채널마다 0~255의 부드러운 가중치 지도라서(가장자리만 중간값) 알파 없이 선형으로 휘고 섞는다.
"""
import os
import numpy as np
import cv2
from PIL import Image

cv2.setNumThreads(1)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHAR = os.path.join(ROOT, 'app', 'assets', 'character')
WHOLE = os.path.join(CHAR, 'whole')
HEAD = os.path.join(CHAR, 'headwear')
OUT = os.path.join(ROOT, 'art', '몸9단계')

# 시작 대비 전체 변화 폭에서 L1~L9가 차지하는 몫 (본기지 견본 levels.py의 값). L1=원래 1단계, L9=원래 5단계.
FRACS = [0.0, 0.30, 0.42, 0.53, 0.64, 0.74, 0.83, 0.92, 1.0]
ALPHA_LO, ALPHA_HI = 0.3, 0.7   # 계산한 그림의 알파 대비를 높여 두 그림이 어긋난 곳의 흐릿한 겹침(유령)을 지운다(기준 그림 그대로일 때는 쓰지 않는다)
SNAP = 0.03          # t가 기준 그림에서 이만큼 안이면 기준 그림을 그대로 쓴다(흐릿해짐 방지)
POSES = ['stand', 'run', 'run-mid', 'run2']
KITS = ['', '-all-black', '-charcoal-sage', '-halfzip', '-jacket', '-race', '-winter-ivory']   # '' = 기본 옷


def load(path, rgba=True):
    im = Image.open(path)
    im = im.convert('RGBA' if rgba else 'RGB')
    return np.asarray(im, dtype=np.float32) / 255.0


def _write(im, path, quality):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', quality=quality, method=4)


def save_webp(arr, path, quality=91, pool=None):
    """float(0~1) 배열 → webp. 4채널이면 RGBA. pool(스레드 풀)을 주면 저장을 뒤로 미룬다(결과는 같다)."""
    a = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
    im = Image.fromarray(a, 'RGBA' if a.shape[2] == 4 else 'RGB')
    if pool is None:
        _write(im, path, quality)
        return None
    return pool.submit(_write, im, path, quality)


def body_area(im):
    """몸 면적(알파>0.5 화소 수)을 몸 높이의 제곱으로 나눈 값(%). 키가 달라 보이는 효과를 지운다."""
    a = im[..., 3] > 0.5
    ys = np.where(a.any(1))[0]
    if len(ys) == 0:
        return 0.0
    h = ys[-1] - ys[0]
    return float(a.sum()) / h / h * 100.0


def pad_to(im, H, W):
    """높이는 아래 맞춤(발바닥 기준), 가로는 가운데 맞춤으로 H×W 틀에 넣는다."""
    dh, dw = H - im.shape[0], W - im.shape[1]
    return np.pad(im, ((dh, 0), (dw // 2, dw - dw // 2), (0, 0)))


def crop_to(im, w):
    """가운데에서 가로 w만 남긴다(pad_to의 거꾸로)."""
    dw = im.shape[1] - w
    l = dw // 2
    return im[:, l:l + w]


def gray(im):
    a = im[..., 3:4]
    rgb = im[..., :3] * a + 0.5 * (1 - a)
    g = cv2.cvtColor((rgb * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    return cv2.addWeighted(g, 0.6, (im[..., 3] * 255).astype(np.uint8), 0.4, 0)   # 실루엣이 잘 잡히게 알파 테두리를 섞는다


_dis = None


def flow(a, b):
    global _dis
    if _dis is None:
        _dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    return _dis.calc(gray(a), gray(b), None)


def warp(arr, f, t, alpha_premult):
    """arr(H,W,C)을 흐름 f의 t배만큼 휜다. alpha_premult이면 RGBA를 알파 미리 곱해서 휜다."""
    h, w = f.shape[:2]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    pm = arr.copy()
    if alpha_premult:
        pm[..., :3] *= pm[..., 3:4]
    return cv2.remap(pm, (gx - t * f[..., 0]).astype(np.float32), (gy - t * f[..., 1]).astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def blend(a, b, fab, fba, t, rgba):
    """같은 틀의 두 그림(a,b)과 두 방향 흐름으로 t 위치(0=a, 1=b)의 그림. rgba면 알파 포함(straight alpha로 돌려준다)."""
    wa = warp(a, -fba, t, rgba)
    wb = warp(b, -fab, 1 - t, rgba)
    m = (1 - t) * wa + t * wb
    if not rgba:
        return np.clip(m, 0, 1)
    al = np.clip(m[..., 3:4], 1e-6, 1)
    out = m.copy()
    out[..., :3] = np.clip(m[..., :3] / al, 0, 1)
    out[..., 3] = np.clip((m[..., 3] - ALPHA_LO) / (ALPHA_HI - ALPHA_LO), 0, 1)
    return out


def on_white(im):
    a = im[..., 3:4]
    return ((im[..., :3] * a + (1 - a)) * 255).astype(np.uint8)


def translucent_ratio(im):
    """알파가 반투명(0.08~0.92)인 화소 수 / 불투명(>0.5) 화소 수. 밑단 겹침이 생기면 오른다."""
    al = im[..., 3]
    op = max(1, int((al > 0.5).sum()))
    return float(((al > 0.08) & (al < 0.92)).sum()) / op


def persons():
    import re
    out = set()
    for f in os.listdir(WHOLE):
        m = re.match(r'^(.+)-1-stand\.webp$', f)
        if m:
            out.add(m.group(1))
    return sorted(out)


def fname(person, stage, pose, kit='', part=''):
    """whole 그림 이름. stage는 1~5 숫자 또는 'L3' 같은 문자열. part: '', '-cloth', '-mask', '-zone', '-s', '-glasses'."""
    return f'{person}-{stage}-{pose}{kit}{part}.webp'
