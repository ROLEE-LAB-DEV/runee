# -*- coding: utf-8 -*-
"""Codex가 저장하지 못한 그림을 그 실행의 원본 폴더(generated_images/<session id>)에서 복사. python art/톤샘플/fix_copy.py T0 1"""
import re, shutil, sys, time
from pathlib import Path
t, n = sys.argv[1], int(sys.argv[2])
outs = re.findall(r'^\d+\. `([^`]+\.png)`', Path(f'briefs/codex-톤샘플-{t}.md').read_text(encoding='utf-8'), re.M)
out = Path(outs[n - 1])
log = Path(f'art/톤샘플/로그/{t}-{n}-log.txt').read_text(encoding='utf-8', errors='ignore')
m = re.search(r'session id: (\S+)', log)
fresh = out.exists() and time.time() - out.stat().st_mtime < 3600
if fresh:
    print('저장됨', out); sys.exit()
if not m:
    print('세션 없음', out); sys.exit()
d = Path.home() / '.codex' / 'generated_images' / m.group(1)
pngs = sorted(d.glob('*.png'), key=lambda p: p.stat().st_mtime) if d.exists() else []
if pngs:
    shutil.copy(pngs[-1], out); print('복사', out, f'(원본 {len(pngs)}장 중 마지막)')
else:
    print('원본 없음', out)
