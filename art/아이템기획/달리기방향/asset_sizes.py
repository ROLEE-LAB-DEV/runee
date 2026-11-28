# 앱 그림의 종류별 용량·장수 세기 (2026-11-28 본기지, 구조 검토용)
#   python art/아이템기획/달리기방향/asset_sizes.py
import os, re, collections, json

root = 'app/assets'
tot = collections.Counter()
cnt = collections.Counter()
part = collections.Counter()
person = collections.Counter()
PAT = re.compile(r'^(?P<pid>.+?)-(?P<st>[1-5])-(?P<pose>stand|run-mid|run2|run)(?:-(?P<rest>.+))?\.webp$')
PARTS = ('s', 'mask', 'cloth', 'zone', 'glasses')
for d, _, fs in os.walk(root):
    for f in fs:
        p = os.path.join(d, f)
        s = os.path.getsize(p)
        rel = os.path.relpath(p, root).replace(os.sep, '/')
        seg = rel.split('/')
        key = seg[0]
        if seg[0] == 'character':
            key = 'character/' + seg[1]
            if seg[1] == 'whole':
                m = PAT.match(f)
                if m:
                    rest = (m.group('rest') or '').split('-')
                    pt = 'main'
                    if rest and rest[-1] in PARTS:
                        pt = rest[-1]
                        rest = rest[:-1]
                    kit = '-'.join(x for x in rest if x) or 'basic'
                    pose = m.group('pose')
                    key = 'whole/' + kit + ('' if pose in ('stand', 'run') else ' (달리기 컷)')
                    part[pt] += s
                    person[m.group('pid')] += s
                else:
                    key = 'whole/기타'
        tot[key] += s
        cnt[key] += 1
print('== 종류별')
for k, v in sorted(tot.items(), key=lambda x: -x[1]):
    print(f'{v/1e6:8.1f}MB {cnt[k]:>6}장  {k}')
print('합계 %.1fMB, %d장' % (sum(tot.values()) / 1e6, sum(cnt.values())))
print('== 전신 그림의 파일 종류별(MB)', {k: round(v / 1e6, 1) for k, v in part.most_common()})
vals = sorted(person.values())
print('== 인물 %d명, 한 인물의 전신 그림 합: 가장 작음 %.2fMB · 가운데 %.2fMB · 가장 큼 %.2fMB' % (len(vals), vals[0] / 1e6, vals[len(vals) // 2] / 1e6, vals[-1] / 1e6))
