# 견본 GPX의 시각을 "방금 끝난 달리기"로 옮긴 사본을 만든다. 사용: python shift-gpx.py <원본> <사본> [끝난 지 몇 분 전] [며칠 전]
import sys, re, datetime as dt
src, dst = sys.argv[1], sys.argv[2]
ago = int(sys.argv[3]) if len(sys.argv) > 3 else 5
days = int(sys.argv[4]) if len(sys.argv) > 4 else 0
s = open(src, encoding='utf8').read()
ts = [dt.datetime.fromisoformat(t.replace('Z', '+00:00')) for t in re.findall(r'<time>([^<]+)</time>', s)]
shift = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=ago, days=days) - max(ts)
s = re.sub(r'<time>([^<]+)</time>', lambda m: '<time>' + (dt.datetime.fromisoformat(m.group(1).replace('Z', '+00:00')) + shift).strftime('%Y-%m-%dT%H:%M:%SZ') + '</time>', s)
open(dst, 'w', encoding='utf8').write(s)
