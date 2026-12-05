# -*- coding: utf-8 -*-
"""새 18명 옷 합성 (2026-12-05 옷 차례). 프로젝트 맨 위에서:
python art/점검/체격별헤어8/도구/kit_new.py <옷키> <id> [<id> ...]      (id = <인물>-<단계>-<자세>)
- 옷 판(체형 4 × 단계 5 × 자세 2 = 40장)은 옛 것을 그대로 쓴다. 새 18명은 자리를 넘겨준 인물과 몸이 같다 → 새로 그리는 그림 없음.
- 공장 도구 파일은 고치지 않는다. 머리·얼굴 원본만 art/점검/체격별헤어8/원본/ 의 새 그림으로 바꿔 끼운다(donor_path).
- 옷마다 쓰는 도구(마른 남성 고침 2026-11-29 때와 같은 갈래):
  · 출시 3벌(winter-ivory·charcoal-sage·all-black): 지금 도구 art/전신/도구/kit_batch.py → art/전신/<옷>/앱용/
  · 레이스·하프집(race·halfzip): 그 옷을 만든 때의 도구(커밋 5e1de97a). 지금 kit_batch는 하프집 목을 하얀 네모로 깨고
    레이스 피부를 밝게 옮긴다. 옛 도구는 %TEMP%/kitold 에 git archive로 푼 것(환경 변수 KIT_OLD_TOOL로 바꿀 수 있음)
  · 재킷(jacket): jacket_compose.run_one의 합성·지도를 그대로 쓰되, 앱 폴더가 아니라 art/전신/재킷/앱용/ 에 쓴다
    (앱에 넣는 것은 그림이 다 끝난 뒤 따로).
- 피부 판정 지킴(겨울 아이보리만): 조끼(#f0d9c3)는 채도가 피부 판정 문턱(C>12) 바로 위라, 판 피부색 맞추기(최대 L-10·a+6·b+6)가
  조끼까지 살구색으로 물들이고 피부 지도에 조끼 줄무늬가 들어갔다(옛 그림에도 있던 흠, 새 가르마에서 더 심함).
  판에서 잰 붉은 기(조끼 a≈4~6, 피부 a≈19~22)로 큰 조끼 덩어리를 피부에서 뺀다."""
import sys, os
import numpy as np, cv2
from PIL import Image

KIT = sys.argv[1]; IDS = sys.argv[2:]
OLD_TOOL = os.environ.get('KIT_OLD_TOOL') or os.path.join(os.environ.get('TEMP', '/tmp'), 'kitold', 'art', '전신', '도구')
USE_OLD = KIT in ('race', 'halfzip') and not os.environ.get('KIT_FORCE_NEW')      # f-slim-*-3-run은 옛 도구가 못 연다(원본-32 f-slim-buzz-3-run이 투명 615×1080) → 지금 도구로
TOOL = OLD_TOOL if USE_OLD else 'art/전신/도구'
if USE_OLD and not os.path.exists(os.path.join(OLD_TOOL, 'kit_batch.py')):
    raise SystemExit(f'옛 도구 없음: {OLD_TOOL} (git archive 5e1de97a art/전신/도구 | tar -x -C %TEMP%/kitold)')
sys.path.insert(0, TOOL)
NEW = 'art/점검/체격별헤어8/원본/'


def patch_donor(mod):
    orig = mod.donor_path

    def donor_path(pid, st, pose):
        p = f'{NEW}{pid}-{st}-{pose}.png'
        return p if os.path.exists(p) else orig(pid, st, pose)
    mod.donor_path = donor_path


if KIT == 'jacket':
    import jacket_compose as J
    patch_donor(J)
    OUT = 'art/전신/재킷/앱용/'; os.makedirs(OUT, exist_ok=True)

    def run_one(pid, st, pose):
        comp, pw, seeds, info, donor_keyed, hair_d = J.compose(pid, st, pose)
        app_old = Image.open(f'{J.APP}{pid}-{st}-{pose}.webp')
        can, tf = J.to_app(comp, donor_keyed, pose, app_old.size)
        size = can.size; rgba = np.asarray(can)
        pw_app = J.transform_arr(pw, tf, size)
        seeds_app = {k: J.transform_arr(v.astype(np.float32), tf, size) > 0.5 for k, v in seeds.items()}
        hair_o = np.clip(J.transform_arr(hair_d, tf, size), 0, 1) * (rgba[..., 3] / 255.0)
        top_m, bot_m, shoe_m, zt, zb, hair, skin, lab = J.maps(rgba, pw_app, seeds_app, pose, hair_o)
        i = f'{pid}-{st}-{pose}'
        can.save(f'{OUT}{i}-jacket.webp', 'WEBP', quality=90, method=6)
        can.resize((can.width // 3, can.height // 3), Image.LANCZOS).save(f'{OUT}{i}-jacket-s.webp', 'WEBP', quality=90, method=6)
        Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(f'{OUT}{i}-jacket-mask.webp', 'WEBP', lossless=True, method=6)
        Image.fromarray((np.dstack([top_m, bot_m, shoe_m]) * 255).astype(np.uint8), 'RGB').save(f'{OUT}{i}-jacket-cloth.webp', 'WEBP', lossless=True, method=6)
        Image.fromarray((np.dstack([zt, zb, np.zeros_like(zt)]) * 255).astype(np.uint8), 'RGB').save(f'{OUT}{i}-jacket-zone.webp', 'WEBP', lossless=True, method=6)
        return info
else:
    sys.argv = [sys.argv[0], KIT]          # kit_batch는 가져올 때 sys.argv[1]로 설정을 읽는다
    import kit_batch as KB
    import kit_compose as K
    import recolor
    patch_donor(K)
    run_one = KB.run_one
    if KIT == 'winter-ivory':
        _masks = recolor.masks

        def masks(rgba):
            hm, sk, face = _masks(rgba)
            lab = cv2.cvtColor(rgba[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
            near = (A < 10) & (L > 55) & (np.hypot(A, B) < 26) & (B > 2)
            near = cv2.morphologyEx(near.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
            n, lb, st, _ = cv2.connectedComponentsWithStats(near.astype(np.uint8), 8)
            ys = np.nonzero(rgba[..., 3] > 128)[0]; H = (ys.max() - ys.min()) if len(ys) else rgba.shape[0]
            big = np.isin(lb, [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] > H * H * 0.004])      # 조끼처럼 큰 덩어리만(얼굴 하이라이트 점은 그대로 피부)
            return hm, (sk * (~big)).astype(sk.dtype), face

        K.masks = masks; KB.masks = masks

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    bad = 0
    for i in IDS:
        pid, st, pose = i.rsplit('-', 2)
        try:
            print('합성', i, run_one(pid, st, pose), flush=True)
        except Exception as e:      # 한 장이 깨져도 나머지는 계속(밤 작업). 실패는 기록에 남긴다
            bad += 1; print('실패', i, type(e).__name__, str(e)[:200], flush=True)
    sys.exit(1 if bad else 0)
