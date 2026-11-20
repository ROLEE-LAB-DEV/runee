# 움직임 컷 지시 만들기 (briefs/codex-동작-컷.md의 [BODY] 틀). python make_prompts.py body <저장경로> <몸id>
import re,sys
from pathlib import Path
R=Path('.')
md=(R/'briefs/codex-동작-컷.md').read_text(encoding='utf-8')
com=(R/'briefs/codex-T5-공통.md').read_text(encoding='utf-8')
TONE=re.search(r'## \[TONE\]\n(.+?)\n',com).group(1); SAFE=re.search(r'## \[SAFE\]\n(.+?)\n',com).group(1)
body=re.search(r'## \[BODY\].*?```\n(.+?)```',md,re.S).group(1)
NOMUSCLE=("The arms are firm but softly rounded with smooth simple surfaces: no visible arm muscles, no biceps bulge, no muscle definition lines; "
          "the legs are smooth and rounded, not muscular. ")
kind,out,bid=sys.argv[1],sys.argv[2],sys.argv[3]
stage=int(re.search(r'-(\d)-run',bid).group(1)); female=bid.startswith('f-')
t=body.replace('{REF}',f'art/캐릭터만들기/몸/{bid}.png')
t=t.replace('(exact same person, body build, white T-shirt, navy running shorts, white socks, gray running shoes, black watch on the forward wrist)',
 '(exact same person and the exact same body build: keep the same roundness or slimness, do not make the body slimmer, rounder, taller or more athletic; the same white T-shirt, navy running shorts, white socks, gray running shoes, black watch on the forward wrist)')
extra=''
if stage>=4: extra+=NOMUSCLE
if female: extra+="The body stays an adult woman's body exactly as in the reference, modest and natural, never sexualized. "
t=t.replace('Plain flat warm cream', extra+'Plain flat warm cream')
print(t.replace('{OUT}',out).replace('{TONE}',TONE).replace('{SAFE}',SAFE))
