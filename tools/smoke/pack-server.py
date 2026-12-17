# 폰 흉내 점검용 "인물 꾸러미 저장소" + "가짜 폰 자료 폴더" 서버 (개발 방, 2026-11-28).
# 파이썬 내장 http.server만 쓴다. 이 PC 안(127.0.0.1)에서만 열린다. 실제 외부 저장소로는 요청하지 않는다.
#   /packs/...            mobile/out/packs/ (node mobile/scripts/make-packs.mjs 가 만든 것) 를 그대로 준다 = 저장소 흉내
#   /__fakefs/<경로>       가짜 폰의 앱 자료 폴더(Directory.Data). GET 읽기 · PUT 쓰기 · DELETE 지우기(폴더면 안까지)
#   /__fakefs-stat/<경로>  {"type": "file"|"directory", "size": n} 또는 204(없음)
#   가짜 자료 폴더에 없는 것은 204로 답한다(404면 점검 도구가 실패한 요청으로 센다)
#   /__fakefs-rename?from=&to=   (POST) 이름 바꾸기
# 쓰는 법: python tools/smoke/pack-server.py <포트> <packs 폴더> <가짜 자료 폴더>
import json
import os
import shutil
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

PORT = int(sys.argv[1])
PACKS = os.path.abspath(sys.argv[2])
FAKE = os.path.abspath(sys.argv[3])
os.makedirs(FAKE, exist_ok=True)


def inside(root, rel):
    path = os.path.abspath(os.path.join(root, unquote(rel).lstrip('/')))
    if not (path == root or path.startswith(root + os.sep)):
        raise ValueError('outside')
    return path


class Handler(SimpleHTTPRequestHandler):
    # 꾸러미 그림마다 새 연결을 열면 끊김 뒤 재시도에서 로컬 요청도 시간 초과가 난다.
    protocol_version = 'HTTP/1.1'
    disable_nagle_algorithm = True

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def reply(self, code, body=b'', kind='application/octet-stream'):
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def route(self):
        u = urlparse(self.path)
        return u.path, parse_qs(u.query)

    def do_GET(self):
        path, _ = self.route()
        try:
            if path.startswith('/packs/'):
                p = inside(PACKS, path[len('/packs/'):])
            elif path.startswith('/__fakefs/'):
                p = inside(FAKE, path[len('/__fakefs/'):])
            elif path.startswith('/__fakefs-stat/'):
                p = inside(FAKE, path[len('/__fakefs-stat/'):])
                if not os.path.exists(p):
                    return self.reply(204)   # 없음(404로 답하면 점검 도구가 실패한 요청으로 센다)
                info = {'type': 'directory' if os.path.isdir(p) else 'file', 'size': 0 if os.path.isdir(p) else os.path.getsize(p)}
                return self.reply(200, json.dumps(info).encode(), 'application/json')
            else:
                return self.reply(404)
        except ValueError:
            return self.reply(403)
        if not os.path.isfile(p):
            if path == '/packs/maps.json':   # 지역 지도 판 목록(2026-12-09 앱이 묻는다): 점검용 저장소에는 지도 묶음이 없으니 빈 목록으로 답해 실패한 요청으로 세지 않게 한다
                return self.reply(200, b'{"format": 1, "regions": {}}', 'application/json')
            return self.reply(204 if path.startswith('/__fakefs/') else 404)
        kind = 'image/webp' if p.endswith('.webp') else 'application/json' if p.endswith('.json') else 'application/octet-stream'
        with open(p, 'rb') as f:
            self.reply(200, f.read(), kind)

    def do_PUT(self):
        path, _ = self.route()
        if not path.startswith('/__fakefs/'):
            return self.reply(404)
        p = inside(FAKE, path[len('/__fakefs/'):])
        os.makedirs(os.path.dirname(p), exist_ok=True)
        n = int(self.headers.get('Content-Length') or 0)
        with open(p, 'wb') as f:
            f.write(self.rfile.read(n))
        self.reply(200, b'{}', 'application/json')

    def do_DELETE(self):
        path, _ = self.route()
        if not path.startswith('/__fakefs/'):
            return self.reply(404)
        p = inside(FAKE, path[len('/__fakefs/'):])
        if os.path.isdir(p):
            shutil.rmtree(p)
        elif os.path.isfile(p):
            os.remove(p)
        else:
            return self.reply(204)
        self.reply(200, b'{}', 'application/json')

    def do_POST(self):
        path, q = self.route()
        if path != '/__fakefs-rename':
            return self.reply(404)
        src = inside(FAKE, q['from'][0])
        dst = inside(FAKE, q['to'][0])
        if not os.path.exists(src):
            return self.reply(204)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.exists(dst):
            return self.reply(409)
        os.rename(src, dst)
        self.reply(200, b'{}', 'application/json')


ThreadingHTTPServer.allow_reuse_address = False
ThreadingHTTPServer.request_queue_size = 128   # 느린 PC에서 연결 거절(대기줄 5개)을 막는다
server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
print(f'pack-server http://127.0.0.1:{PORT}', flush=True)
server.serve_forever()
