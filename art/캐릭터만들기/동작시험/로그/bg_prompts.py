import re,sys
md=open('briefs/codex-동작-배경.md',encoding='utf-8').read()
base=re.search(r'```\n(.+?)```',md,re.S).group(1)
k,out=sys.argv[1],sys.argv[2]
key={'flat':'flat(강변)','hill':'hill(언덕)','finalHill':'finalHill(막판 언덕)'}[k]
line=[l for l in md.splitlines() if l.startswith('- '+key)][0].split(': ',1)[1]
scene,bottom=line.split(' BOTTOM = ')
print(base.replace('{OUT}',out).replace('{SCENE}',scene).replace('{BOTTOM}',bottom.rstrip('.')))
