# -*- coding: utf-8 -*-
"""Codex 마지막 답변에서 원본 PNG 경로를 찾아 지정 이름으로 복사한다.
쓰는 법: python copy_out.py <답.txt> <저장폴더> <이름1> <이름2> ...  (답에 나온 순서대로)"""
import re, sys, shutil
from pathlib import Path
txt = Path(sys.argv[1]).read_text(encoding='utf-8')
paths = [p.replace('\\', '/') for p in re.findall(r'(C:[/\\]Users[/\\]user[/\\]\.codex[/\\]generated_images[^\s\)\]`>]+?\.png)', txt)]
seen = []
for p in paths:
    if p not in seen: seen.append(p)
dst = Path(sys.argv[2]); dst.mkdir(parents=True, exist_ok=True)
for name, p in zip(sys.argv[3:], seen):
    shutil.copy(p, dst / name); print('복사', name)
if len(seen) < len(sys.argv) - 3: print('경로 부족', len(seen))
