# -*- coding: utf-8 -*-
"""Codex가 저장하지 못한 그림을 그 실행의 원본 폴더(generated_images/<session id>)에서 복사한다. python t5_fix.py <작업id>"""
import re, shutil, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from t5_jobs import spec, ROOT
j = sys.argv[1]
out = ROOT / spec(j)[0]
log = ROOT / 'art/캐릭터만들기/로그-T5' / (j.replace(':', '_') + '-log.txt')
txt = log.read_text(encoding='utf-8', errors='ignore') if log.exists() else ''
if out.exists() and time.time() - out.stat().st_mtime < 1800:
    print('저장됨', j); sys.exit()
m = re.search(r'session id: (\S+)', txt)
d = Path.home() / '.codex' / 'generated_images' / m.group(1) if m else None
pngs = sorted(d.glob('*.png'), key=lambda p: p.stat().st_mtime) if d and d.exists() else []
if pngs:
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(pngs[-1], out); print('복사', j, f'(원본 {len(pngs)}장 중 마지막)')
else:
    print('실패', j, '(원본 없음)')
