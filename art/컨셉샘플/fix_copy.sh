# 저장 실패한 묶음의 원본을 지시문 순서대로 제 경로로 복사: fixcopy 6A 6B ...
fixcopy(){ export PYTHONUTF8=1; for n in "$@"; do c=$(grep -c generated_images art/컨셉샘플/로그/$n-답.txt); [ "$c" -gt 0 ] || continue; python - "$n" <<'P'
import re, shutil, sys
from pathlib import Path
n = sys.argv[1]
outs = re.findall(r'^\d+\. `([^`]+\.png)`', Path(f'briefs/codex-컨셉샘플-{n}.md').read_text(encoding='utf-8'), re.M)
txt = Path(f'art/컨셉샘플/로그/{n}-답.txt').read_text(encoding='utf-8')
srcs = []
for p in re.findall(r'(C:[/\]Users[/\]user[/\]\.codex[/\]generated_images[^\s\)\]`>]+?\.png)', txt):
    p = p.replace('\', '/')
    if p not in srcs: srcs.append(p)
for o, s in zip(outs, srcs):
    if not Path(o).exists(): shutil.copy(s, o); print('복사', o)
P
done; }
