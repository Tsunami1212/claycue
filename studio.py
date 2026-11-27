#!/usr/bin/env python3
"""Start ClayCue on loopback. Python 3.9+, standard library only."""
import argparse
import json
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import secrets
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from engine.jobs import Busy, Jobs, ROOT
from engine.local_config import load_local_config

WEB = ROOT / "web"


def serve(port, folder):
    jobs, nonce = Jobs(folder), secrets.token_urlsafe(32)

    class Handler(BaseHTTPRequestHandler):
        server_version = "ClayCue/0.1"
        sys_version = ""

        def log_message(self, *args):
            pass  # Do not record prompts, provider data, project names or query strings.

        def trusted(self):
            hosts = {"127.0.0.1:%d" % self.server.server_port, "localhost:%d" % self.server.server_port}
            origin = self.headers.get("Origin")
            return self.headers.get("Host") in hosts and (not origin or origin in {"http://" + h for h in hosts}) and self.headers.get("Sec-Fetch-Site") != "cross-site"

        def send_bytes(self, code, data, kind, filename=None):
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
            if filename:
                self.send_header("Content-Disposition", 'attachment; filename="' + filename + '"')
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def js(self, status, body):
            self.send_bytes(status, json.dumps(body, ensure_ascii=False, allow_nan=False).encode(), "application/json; charset=utf-8")

        def do_GET(self):
            if not self.trusted():
                return self.js(403, {"error": "仅允许本机同源访问。"})
            path = urlsplit(self.path).path
            if path == "/api/status":
                return self.js(200, dict(session=nonce, **jobs.status()))
            match = re.fullmatch(r"/api/exports/([0-9a-f-]{36})(/video)?", path)
            if match:
                try:
                    row = jobs.progress(match[1])
                    if not match[2]:
                        return self.js(200, row)
                    if row["phase"] != "ready":
                        return self.js(409, {"error": "视频尚未通过校验。"})
                    return self.send_bytes(200, jobs.media(match[1]).read_bytes(), "video/mp4", "claycue-take.mp4")
                except (ValueError, KeyError, OSError):
                    return self.js(404, {"error": "任务不存在或已过期。"})
            path = "/index.html" if path == "/" else path
            if not re.fullmatch(r"/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.(?:html|mjs|css|svg)", path):
                return self.js(404, {"error": "Not found"})
            file = (WEB / path[1:]).resolve()
            if WEB not in file.parents or not file.is_file():
                return self.js(404, {"error": "Not found"})
            return self.send_bytes(200, file.read_bytes(), "text/javascript; charset=utf-8" if file.suffix == ".mjs" else mimetypes.guess_type(str(file))[0] or "application/octet-stream")

        def do_POST(self):
            if not self.trusted() or not secrets.compare_digest(self.headers.get("X-ClayCue-Session", "").encode(), nonce.encode()):
                return self.js(403, {"error": "会话已过期或来源不符，请重新打开工作台。"})
            path = urlsplit(self.path).path
            ops = {"/api/plan": (jobs.plan, 2300000), "/api/build": (jobs.build, 2048), "/api/export": (jobs.export, 16 * 1024**2)}
            if path not in ops:
                return self.js(404, {"error": "Not found"})
            handler, limit = ops[path]
            try:
                if self.headers.get_content_type() != "application/json":
                    return self.js(415, {"error": "需要 JSON。"})
                length = int(self.headers.get("Content-Length", "-1"))
                if not 0 < length <= limit:
                    return self.js(413, {"error": "请求为空或过大。"})
                self.connection.settimeout(30)
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict):
                    raise ValueError("需要 JSON 对象。")
                return self.js(200, handler(body))
            except Busy as ex:
                return self.js(409, {"error": str(ex)})
            except (ValueError, TypeError, RecursionError, KeyError, OverflowError) as ex:
                return self.js(400, {"error": str(ex)[:180] if type(ex) is ValueError else "输入数据无效。"})
            except Exception:
                return self.js(500, {"error": "本机任务未能完成；不会自动重试。"})

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


if __name__ == "__main__":
    load_local_config(ROOT / ".env")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=4173)
    a = p.parse_args()
    with TemporaryDirectory(prefix="claycue-") as work, serve(a.port, work) as server:
        print("ClayCue: http://127.0.0.1:%s/  (Ctrl+C to stop)" % server.server_port, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
