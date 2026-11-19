# -*- coding: utf-8 -*-
"""저장 실패한 묶음의 원본을 지시문 순서대로 제 경로로 복사. python art/컨셉샘플/fix_copy.py 7A 7B ..."""
import re
import shutil
import sys
from pathlib import Path

for n in sys.argv[1:]:
    outs = re.findall(r'^\d+\. `([^`]+\.png)`', Path(f'briefs/codex-컨셉샘플-{n}.md').read_text(encoding='utf-8'), re.M)
    txt = Path(f'art/컨셉샘플/로그/{n}-답.txt').read_text(encoding='utf-8')
    srcs = []
    for p in re.findall(r'(C:[/\\]Users[/\\]user[/\\]\.codex[/\\]generated_images[^\s\)\]`>]+?\.png)', txt):
        p = p.replace(chr(92), '/')
        if p not in srcs:
            srcs.append(p)
    # 답에 나온 원본 경로는 지시문 순서와 같다고 본다. 이미 저장된 파일은 건너뛰되, 원본 목록에서는 순서를 맞춘다
    named = {}
    for o in outs:
        stem = Path(o).name
        for s in srcs:
            pass
    for o, s in zip(outs, srcs) if len(srcs) == len(outs) else []:
        if not Path(o).exists():
            shutil.copy(s, o); print('복사', o)
    if len(srcs) != len(outs):
        # 일부만 실패: 답 파일에서 파일 이름 바로 뒤에 나온 원본 경로를 짝짓는다
        for o in outs:
            if Path(o).exists():
                continue
            m = re.search(re.escape(Path(o).name) + r'.{0,400}?(C:[/\\]Users[/\\]user[/\\]\.codex[/\\]generated_images[^\s\)\]`>]+?\.png)', txt, re.S)
            if m:
                shutil.copy(m.group(1).replace(chr(92), '/'), o); print('복사', o)
            else:
                print('못 찾음', o)
