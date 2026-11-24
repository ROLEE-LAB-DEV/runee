# -*- coding: utf-8 -*-
"""Codex 그림 저장 섞임 막기 (2026-11-23): python art/전신/도구/pin_output.py <codex 로그> <저장할 경로>
- 로그 첫머리의 "session id"로 그 실행이 만든 원본 폴더(~/.codex/generated_images/<session id>/)를 찾고,
  그 안의 가장 마지막 그림을 저장 경로로 복사한다(Codex가 저장한 파일보다 이것을 믿는다: 동시 실행에서 다른 작업의 그림이 저장되는 일이 있었다).
- 저장 경로 옆 <이름>.src.txt에 원본 경로·시각을 적는다(나중에 짝 확인용). 원본이 없으면 아무것도 바꾸지 않고 '원본 없음'을 출력한다."""
import sys, os, re, shutil, time
log, dst = sys.argv[1], sys.argv[2]
t = open(log, encoding='utf-8', errors='ignore').read(4000) if os.path.exists(log) else ''
m = re.search(r'session id:\s*([0-9a-f-]+)', t)
d = os.path.join(os.path.expanduser('~'), '.codex', 'generated_images', m.group(1)) if m else None
if not d or not os.path.isdir(d):
    print('원본 없음', dst); sys.exit(0)
fs = sorted((os.path.join(d, f) for f in os.listdir(d) if f.endswith('.png')), key=os.path.getmtime)
if not fs:
    print('원본 없음', dst); sys.exit(0)
src = fs[-1]
shutil.copy(src, dst)
open(os.path.splitext(dst)[0] + '.src.txt', 'w', encoding='utf-8').write(f'{src}\n{time.ctime(os.path.getmtime(src))}\n그림 {len(fs)}장 중 마지막\n')
print('고정', os.path.basename(dst), '←', os.path.basename(d), os.path.basename(src))
