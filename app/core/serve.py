# 개발용 작은 서버: python 내장 http.server에 "저장하지 말고 항상 새로 받기" 머리글만 더했다.
# 쓰는 법: python app/core/serve.py 포트 [lan]   (lan을 붙이면 같은 와이파이의 폰에서도 열림)   (프로젝트 맨 위에서 실행)
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # 조용히
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8780
    ThreadingHTTPServer(("0.0.0.0" if "lan" in sys.argv[2:] else "127.0.0.1", port), NoCacheHandler).serve_forever()
