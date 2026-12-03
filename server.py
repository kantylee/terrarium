#!/usr/bin/env python3
"""
Neon Aquarium — 零依賴本機雙協議伺服器 (HTTP + HTTPS + SSE 即時跨屏橋接)

- 若部署在 GitHub Pages，不需執行本檔（前端自動走 WebRTC P2P 跨裝置連線）
- 若想在無外網或本機快速開發測試，執行 python3 server.py 即可啟動 HTTP (:8080) 與 HTTPS (:8443)
"""

import json
import mimetypes
import os
import queue
import signal
import socket
import ssl
import subprocess
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT_DIR = Path(__file__).resolve().parent
CERT_DIR = ROOT_DIR / ".certs"
CERT_FILE = CERT_DIR / "cert.pem"
KEY_FILE = CERT_DIR / "key.pem"
IP_RECORD_FILE = CERT_DIR / "lan_ip.txt"

HTTP_PORT = int(os.environ.get("AQUARIUM_HTTP_PORT", "8080"))
HTTPS_PORT = int(os.environ.get("AQUARIUM_HTTPS_PORT", "8443"))

BLOCKED_PREFIXES = ("/.git", "/.certs", "/server.py")


def detect_lan_ip() -> str:
    """偵測本機在區網 (Wi-Fi) 中的 IP 位址，供手機掃碼連線使用。"""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        hostname_ip = socket.gethostbyname(socket.gethostname())
        if hostname_ip and not hostname_ip.startswith("127."):
            return hostname_ip
    except OSError:
        pass
    return "127.0.0.1"


def ensure_self_signed_cert(lan_ip: str) -> bool:
    """使用系統內建 openssl 產生含 SAN 的自簽憑證，讓本機區網測試也能開啟手機陀螺儀。"""
    CERT_DIR.mkdir(parents=True, exist_ok=True)
    prev_ip = IP_RECORD_FILE.read_text().strip() if IP_RECORD_FILE.exists() else ""

    if CERT_FILE.exists() and KEY_FILE.exists() and prev_ip == lan_ip:
        return True

    conf_file = CERT_DIR / "openssl.cnf"
    san_entries = ["DNS:localhost", "IP:127.0.0.1"]
    if lan_ip != "127.0.0.1":
        san_entries.append(f"IP:{lan_ip}")

    conf_file.write_text(
        "[req]\n"
        "default_bits = 2048\n"
        "prompt = no\n"
        "default_md = sha256\n"
        "distinguished_name = dn\n"
        "x509_extensions = v3_ext\n"
        "\n"
        "[dn]\n"
        "CN = NeonAquariumLocal\n"
        "\n"
        "[v3_ext]\n"
        "basicConstraints = CA:FALSE\n"
        "keyUsage = digitalSignature, keyEncipherment\n"
        "extendedKeyUsage = serverAuth\n"
        f"subjectAltName = {', '.join(san_entries)}\n",
        encoding="utf-8",
    )

    try:
        subprocess.run(
            [
                "openssl",
                "req",
                "-x509",
                "-nodes",
                "-days",
                "365",
                "-newkey",
                "rsa:2048",
                "-keyout",
                str(KEY_FILE),
                "-out",
                str(CERT_FILE),
                "-config",
                str(conf_file),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        IP_RECORD_FILE.write_text(lan_ip, encoding="utf-8")
        return True
    except Exception as exc:
        print(f"[警告] 無法自動產生 HTTPS 憑證 ({exc})，僅啟動 HTTP 伺服器。")
        return False


class EventBroker:
    """依房間碼隔離的極輕量記憶體內 SSE 訊息中心。"""

    def __init__(self):
        self._lock = threading.Lock()
        self._rooms = {}  # room -> {"tank": set(), "jar": set()}

    def _get_room(self, room: str) -> dict:
        r = (room or "default").upper()
        if r not in self._rooms:
            self._rooms[r] = {"tank": set(), "jar": set()}
        return self._rooms[r]

    def register(self, room: str, role: str) -> queue.Queue:
        q = queue.Queue(maxsize=128)
        with self._lock:
            self._get_room(room).setdefault(role, set()).add(q)
        self.broadcast_presence(room)
        return q

    def unregister(self, room: str, role: str, q: queue.Queue):
        with self._lock:
            rm = self._rooms.get((room or "default").upper())
            if rm:
                rm.get(role, set()).discard(q)
        self.broadcast_presence(room)

    def counts(self, room: str) -> dict:
        with self._lock:
            rm = self._rooms.get((room or "default").upper(), {})
            return {
                "tanks": len(rm.get("tank", ())),
                "jars": len(rm.get("jar", ())),
            }

    def publish(self, room: str, target_role: str, event_obj: dict):
        payload = f"data: {json.dumps(event_obj, ensure_ascii=False)}\n\n".encode("utf-8")
        with self._lock:
            rm = self._rooms.get((room or "default").upper(), {})
            targets = list(rm.get(target_role, ()))
        for q in targets:
            try:
                q.put_nowait(payload)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(payload)
                except queue.Empty:
                    pass

    def broadcast_presence(self, room: str):
        c = self.counts(room)
        msg = {"type": "presence", "payload": c, "ts": int(time.time() * 1000)}
        self.publish(room, "tank", msg)
        self.publish(room, "jar", msg)


BROKER = EventBroker()
LAN_IP = detect_lan_ip()
HTTPS_ENABLED = False


class AquariumHandler(SimpleHTTPRequestHandler):
    """靜態網頁 + SSE 即時事件 + REST 發送端點。"""

    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def log_message(self, format, *args):
        if args and isinstance(args[0], str) and ("/api/send" in args[0] or "200" in str(args[1])):
            return
        super().log_message(format, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)

        if any(parsed.path.startswith(p) for p in BLOCKED_PREFIXES):
            self.send_error(HTTPStatus.FORBIDDEN, "Forbidden")
            return

        if parsed.path == "/api/info":
            info = {
                "lanIp": LAN_IP,
                "httpPort": HTTP_PORT,
                "httpsPort": HTTPS_PORT if HTTPS_ENABLED else None,
                "httpsEnabled": HTTPS_ENABLED,
            }
            self._send_json(info)
            return

        if parsed.path == "/api/events":
            qs = parse_qs(parsed.query)
            role = qs.get("role", ["tank"])[0]
            room = qs.get("room", ["default"])[0]
            if role not in ("tank", "jar"):
                role = "tank"
            self._handle_sse(room, role)
            return

        if parsed.path == "/jar":
            self.path = "/jar.html" + (f"?{parsed.query}" if parsed.query else "")

        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/send":
            self.send_error(HTTPStatus.NOT_FOUND, "Unknown endpoint")
            return

        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 65536:
            self.send_error(HTTPStatus.BAD_REQUEST, "Invalid payload size")
            return

        try:
            body = self.rfile.read(length)
            msg = json.loads(body.decode("utf-8"))
        except Exception:
            self.send_error(HTTPStatus.BAD_REQUEST, "Invalid JSON")
            return

        room = msg.get("room", "default")
        target = msg.get("to")
        if target not in ("tank", "jar", "all"):
            target = "tank"

        envelope = {
            "from": msg.get("from", "unknown"),
            "type": msg.get("type", "ping"),
            "payload": msg.get("payload", {}),
            "ts": int(time.time() * 1000),
        }

        if target == "all":
            BROKER.publish(room, "tank", envelope)
            BROKER.publish(room, "jar", envelope)
        else:
            BROKER.publish(room, target, envelope)

        self._send_json({"ok": True})

    def _send_json(self, obj: dict, status=HTTPStatus.OK):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _handle_sse(self, room: str, role: str):
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        q = BROKER.register(room, role)
        try:
            init_msg = {
                "type": "presence",
                "payload": BROKER.counts(room),
                "ts": int(time.time() * 1000),
            }
            self.wfile.write(
                f"data: {json.dumps(init_msg, ensure_ascii=False)}\n\n".encode("utf-8")
            )
            self.wfile.flush()

            while True:
                try:
                    chunk = q.get(timeout=15.0)
                    self.wfile.write(chunk)
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError, OSError):
            pass
        finally:
            BROKER.unregister(room, role, q)


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global HTTPS_ENABLED
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("application/javascript", ".mjs")

    HTTPS_ENABLED = ensure_self_signed_cert(LAN_IP)

    servers = []
    http_server = ReusableThreadingHTTPServer(("0.0.0.0", HTTP_PORT), AquariumHandler)
    servers.append(("HTTP", http_server))

    if HTTPS_ENABLED:
        https_server = ReusableThreadingHTTPServer(("0.0.0.0", HTTPS_PORT), AquariumHandler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=str(CERT_FILE), keyfile=str(KEY_FILE))
        https_server.socket = ctx.wrap_socket(https_server.socket, server_side=True)
        servers.append(("HTTPS", https_server))

    for name, srv in servers:
        t = threading.Thread(target=srv.serve_forever, name=name, daemon=True)
        t.start()

    print("\n" + "=" * 62)
    print("  🐠  NEON AQUARIUM — 本機測試伺服器已啟動")
    print("=" * 62)
    print(f"  💻 電腦打開魚缸：   http://localhost:{HTTP_PORT}")
    if HTTPS_ENABLED:
        print(f"  📱 手機區網測試：   https://{LAN_IP}:{HTTPS_PORT}/jar.html")
    print("  🌐 推上 GitHub Pages 後免開本機伺服器，自動走 WebRTC P2P！")
    print("=" * 62)
    print("  按 Ctrl+C 停止伺服器\n")

    stop_event = threading.Event()

    def handle_signal(_sig, _frame):
        stop_event.set()

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    try:
        while not stop_event.is_set():
            stop_event.wait(0.5)
    finally:
        print("\n正在關閉伺服器...")
        for _, srv in servers:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    main()
