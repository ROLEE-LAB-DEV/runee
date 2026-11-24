# 확인용 서버: 프로젝트 맨 위를 보여 주고, POST /save/<이름>.png 로 받은 그림을 art/캐릭터만들기/품질올리기/캡처/ 에 저장한다.
# 쓰는 법: python art/캐릭터만들기/도구/save_server.py 8792  (127.0.0.1에만 열림)
import base64, os, sys, http.server, urllib.parse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'art', '캐릭터만들기', '품질올리기', '캡처')
if len(sys.argv) > 2: OUT = os.path.join(ROOT, sys.argv[2])   # 저장 폴더(프로젝트 맨 위 기준, 2026-11-22)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def do_POST(self):
        name = urllib.parse.unquote(self.path)
        if not name.startswith('/save/') or '..' in name or '/' in name[6:]:
            self.send_error(400); return
        n = int(self.headers.get('Content-Length', 0))
        data = self.rfile.read(n)
        if data.startswith(b'data:'): data = base64.b64decode(data.split(b',', 1)[1])
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name[6:]), 'wb') as f: f.write(data)
        self.send_response(200); self.end_headers(); self.wfile.write(b'ok')

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8792
    http.server.ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
