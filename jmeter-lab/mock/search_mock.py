"""本地模拟搜索服务（JMeter 性能测试实验用）。

行为按实验任务书描述：
  - 每个请求处理耗时约 250ms；
  - 最多 4 个请求同时进入处理阶段，其余请求排队等待；
  - 响应体回显搜索词 wd，并返回 HTTP 200。

用法:
    python search_mock.py --port 8088 --delay 0.25 --concurrency 4
"""

import argparse
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from datetime import datetime

_lock = threading.Lock()
_counter = {"total": 0, "inflight": 0, "peak_inflight": 0}
_processing = threading.Semaphore(4)
_config = {"delay": 0.25, "log": None, "concurrency": 4}


def _record_request(wd: str, queue_ms: float, total_ms: float) -> int:
    with _lock:
        _counter["total"] += 1
        seq = _counter["total"]
        if _config["log"]:
            with open(_config["log"], "a", encoding="utf-8") as fh:
                fh.write(
                    f"{datetime.now().isoformat(timespec='milliseconds')}\t"
                    f"seq={seq}\twd={wd}\tqueue={queue_ms:.0f}ms\ttotal={total_ms:.0f}ms\n"
                )
    return seq


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "MockSearch/1.0"

    def log_message(self, fmt, *args):  # 静音默认 stderr 日志
        pass

    def do_GET(self):
        t0 = time.perf_counter()
        parsed = urlparse(self.path)
        if parsed.path != "/s":
            body = "404".encode()
            self.send_response(404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        wd = (parse_qs(parsed.query).get("wd") or ["(empty)"])[0]
        t_wait = time.perf_counter()

        # 4 个处理槽位，其余请求在这里排队
        with _processing:
            t_enter = time.perf_counter()
            with _lock:
                _counter["inflight"] += 1
                _counter["peak_inflight"] = max(_counter["peak_inflight"], _counter["inflight"])
            time.sleep(_config["delay"])
            with _lock:
                _counter["inflight"] -= 1

        t_done = time.perf_counter()
        queue_ms = (t_enter - t_wait) * 1000
        total_ms = (t_done - t0) * 1000
        seq = _record_request(wd, queue_ms, total_ms)

        html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>{wd} - 本地模拟搜索结果</title></head>
<body>
<h1>模拟搜索结果页</h1>
<p class="query">搜索词：{wd}</p>
<p class="seq">本次请求序号：{seq}</p>
<p class="notice">本页面由本地教学模拟服务生成，处理耗时约 {int(_config['delay']*1000)} ms，最大并发 {_config['concurrency']}。</p>
</body></html>"""
        body = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", "0")
        self.end_headers()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8088)
    ap.add_argument("--delay", type=float, default=0.25)
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--log", default=None)
    args = ap.parse_args()

    global _processing
    _processing = threading.Semaphore(max(1, args.concurrency))
    _config["delay"] = args.delay
    _config["log"] = args.log
    _config["concurrency"] = args.concurrency

    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    srv.daemon_threads = True
    print(
        f"mock search service listening on http://127.0.0.1:{args.port}/s "
        f"delay={args.delay*1000:.0f}ms concurrency={args.concurrency}",
        flush=True,
    )
    srv.serve_forever()


if __name__ == "__main__":
    main()
