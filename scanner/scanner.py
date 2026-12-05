import hmac
import json
import os
import socket
import struct
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_FILE_BYTES = 20 * 1024 * 1024
API_KEY = os.environ.get("SCANNER_API_KEY", "")
CLAMD_HOST = os.environ.get("CLAMD_HOST", "127.0.0.1")
CLAMD_PORT = int(os.environ.get("CLAMD_PORT", "3310"))
PORT = int(os.environ.get("PORT", "8080"))

if len(API_KEY) < 32:
    raise RuntimeError("SCANNER_API_KEY must contain at least 32 characters")


def clamd_command(command: bytes, payload: bytes | None = None) -> str:
    with socket.create_connection((CLAMD_HOST, CLAMD_PORT), timeout=75) as connection:
        connection.settimeout(75)
        connection.sendall(command)
        if payload is not None:
            connection.sendall(b"zINSTREAM\\0")
            view = memoryview(payload)
            for offset in range(0, len(view), 64 * 1024):
                chunk = view[offset:offset + 64 * 1024]
                connection.sendall(struct.pack("!I", len(chunk)))
                connection.sendall(chunk)
            connection.sendall(struct.pack("!I", 0))
        response = bytearray()
        while not response.endswith(b"\\0"):
            chunk = connection.recv(4096)
            if not chunk:
                break
            response.extend(chunk)
        return response.rstrip(b"\\0").decode("utf-8", errors="replace")


class Handler(BaseHTTPRequestHandler):
    server_version = "KUHRSA-Document-Scanner"

    def send_json(self, status: int, body: dict):
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path != "/healthz":
            self.send_json(404, {"status": "not_found"})
            return
        try:
            result = clamd_command(b"zPING\\0")
            if result != "PONG":
                raise RuntimeError("Unexpected ClamAV ping response")
            self.send_json(200, {"status": "ready", "engine": "ClamAV"})
        except Exception:
            self.send_json(503, {"status": "unavailable"})

    def do_POST(self):
        if self.path != "/scan":
            self.send_json(404, {"status": "not_found"})
            return
        supplied = self.headers.get("Authorization", "")
        expected = "Bearer " + API_KEY
        if not hmac.compare_digest(supplied, expected):
            self.send_json(401, {"status": "unauthorized"})
            return
        if self.headers.get("Content-Type", "").split(";")[0].lower() != "application/octet-stream":
            self.send_json(415, {"status": "unsupported_media_type"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, {"status": "invalid_content_length"})
            return
        if size < 1 or size > MAX_FILE_BYTES:
            self.send_json(413, {"status": "file_size_rejected"})
            return
        payload = self.rfile.read(size)
        if len(payload) != size:
            self.send_json(400, {"status": "incomplete_upload"})
            return
        try:
            verdict = clamd_command(b"", payload)
        except Exception:
            self.send_json(503, {"status": "scanner_unavailable"})
            return
        if verdict.endswith(": OK"):
            self.send_json(200, {"status": "clean"})
        elif verdict.endswith(" FOUND"):
            self.send_json(200, {"status": "infected", "signature": verdict.rsplit(": ", 1)[-1].removesuffix(" FOUND")[:160]})
        else:
            self.send_json(503, {"status": "inconclusive"})

    def log_message(self, format, *args):
        # Avoid logging filenames, authorization headers, or request contents.
        print("scanner-http: " + (format % args))


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
