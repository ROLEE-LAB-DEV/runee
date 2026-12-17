# 개발용 작은 서버: python 내장 http.server에 "저장하지 말고 항상 새로 받기" 머리글만 더했다.
# 쓰는 법: python app/core/serve.py 포트 [lan] [open]   (프로젝트 맨 위에서 실행)
#   lan  : 같은 와이파이의 폰에서도 열림
#   open : 서버가 뜬 뒤 브라우저로 앱 주소를 연다
# 포트가 이미 쓰이고 있으면(다른 서버가 남아 있을 때) 다음 번호를 차례로 시도한다(최대 20개).
import os
import socket
import sys
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    # 폰 흉내에서 모듈마다 TCP 연결과 스레드를 새로 만드는 시간을 줄인다.
    if os.environ.get("RUNEE_NO_BROWSER") == "1":
        protocol_version = "HTTP/1.1"
        disable_nagle_algorithm = True

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # 조용히
        pass


class StrictServer(ThreadingHTTPServer):
    # 윈도에서는 기본값이 다른 프로그램이 쓰는 포트에도 겹쳐 붙을 수 있어서 끈다
    allow_reuse_address = False
    # 기본 대기줄(5)이 차면 윈도는 연결을 거절해, 느린 PC에서 크롬이 모듈을 여럿 한꺼번에 부를 때 ERR_CONNECTION_REFUSED가 난다
    request_queue_size = 128


def answering(port):
    # 이미 이 PC에서 그 포트로 응답하는 서버가 있는가(윈도는 0.0.0.0과 127.0.0.1에 겹쳐 붙는 것을 막지 않는다)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) == 0


def bind(host, first_port, tries=20):
    for port in range(first_port, first_port + tries):
        if answering(port):
            continue
        try:
            return StrictServer((host, port), NoCacheHandler), port
        except OSError:
            continue
    raise OSError(f"{first_port}~{first_port + tries - 1} 포트를 모두 다른 프로그램이 쓰고 있어요.")


if __name__ == "__main__":
    args = sys.argv[1:]
    port = int(args[0]) if args and args[0].isdigit() else 8780
    host = "0.0.0.0" if "lan" in args else "127.0.0.1"
    server, port = bind(host, port)
    url = f"http://localhost:{port}/app/"
    print(f" 주소: {url}", flush=True)
    if "open" in args and not os.environ.get("RUNEE_NO_BROWSER"):
        webbrowser.open(url)
    server.serve_forever()
