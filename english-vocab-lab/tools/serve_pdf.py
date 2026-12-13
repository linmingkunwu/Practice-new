"""只读本地 PDF 服务，供浏览器内 PDF.js 真实读取大文件测试使用。

仅监听 127.0.0.1，目录固定为 D:/qqdownloads，不提供写入能力。
"""
import http.server
import os
import socketserver

ROOT = r"D:\qqdownloads"
PORT = 8791


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        super().end_headers()

    def log_message(self, *args):
        pass


os.chdir(ROOT)
socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Handler) as httpd:
    httpd.serve_forever()
