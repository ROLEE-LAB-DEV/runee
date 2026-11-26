# 한 벌 앱용 폴더 용량 표: python art/전신/도구/kit_size.py <폴더> ...
import os, sys
for D in sys.argv[1:]:
    s = {}
    for f in os.listdir(D):
        k = 'js' if f.endswith('.js') else 'item' if f.startswith('item') else next((x for x in ['-s', '-mask', '-cloth', '-zone', '-glasses'] if f.endswith(x + '.webp')), '본')
        s[k] = s.get(k, 0) + os.path.getsize(os.path.join(D, f))
    print(D, {k: round(v / 1e6, 1) for k, v in sorted(s.items())}, '합계', round(sum(s.values()) / 1e6, 1), 'MB')
