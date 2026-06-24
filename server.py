#!/usr/bin/env python3
"""
Interactive Map Server
Serves static files + REST API for persistent pin storage in pins.json
Usage: python server.py
"""

import json
import os
import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, urlencode, parse_qs
import urllib.request

PINS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pins.json")
PORT = 8080


class MapAPIHandler(SimpleHTTPRequestHandler):
    """Extends SimpleHTTPRequestHandler to add /api/pins endpoints."""

    # ------------------------------------------------------------------ #
    # CORS & common response helpers
    # ------------------------------------------------------------------ #
    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        return self.rfile.read(length).decode("utf-8") if length > 0 else ""

    # ------------------------------------------------------------------ #
    # OPTIONS (preflight)
    # ------------------------------------------------------------------ #
    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    # ------------------------------------------------------------------ #
    # GET
    # ------------------------------------------------------------------ #
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/pins":
            self._handle_get_pins()
        elif parsed.path == "/api/nominatim":
            self._handle_nominatim_proxy(parsed)
        else:
            super().do_GET()

    def _handle_nominatim_proxy(self, parsed):
        """Proxy Nominatim reverse geocode requests to bypass CORS."""
        query = parsed.query
        url = f"https://nominatim.openstreetmap.org/reverse?{query}"
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "MarbaMapApp/1.0 (local server proxy)"}
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = resp.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:
            self._send_json({"error": str(e)}, status=502)

    def _handle_get_pins(self):
        try:
            if os.path.exists(PINS_FILE):
                with open(PINS_FILE, "r", encoding="utf-8") as f:
                    pins = json.load(f)
            else:
                pins = []
            self._send_json(pins)
        except Exception as e:
            self._send_json({"error": str(e)}, status=500)

    # ------------------------------------------------------------------ #
    # POST
    # ------------------------------------------------------------------ #
    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/pins":
            self._handle_post_pins()
        else:
            self.send_response(404)
            self.end_headers()

    def _handle_post_pins(self):
        try:
            body = self._read_body()
            pins = json.loads(body) if body.strip() else []

            if not isinstance(pins, list):
                self._send_json({"error": "Expected JSON array"}, status=400)
                return

            with open(PINS_FILE, "w", encoding="utf-8") as f:
                json.dump(pins, f, ensure_ascii=False, indent=2)

            self._send_json({"ok": True, "saved": len(pins)})
        except Exception as e:
            self._send_json({"error": str(e)}, status=500)

    # ------------------------------------------------------------------ #
    # Suppress default request logs (optional: keep clean console)
    # ------------------------------------------------------------------ #
    def log_message(self, fmt, *args):
        # Only log API calls and key file types; suppress noise
        try:
            first_arg = str(args[0]) if args else ""
            if "/api/" in first_arg or self.path.endswith((".html", ".js", ".css")):
                super().log_message(fmt, *args)
        except Exception:
            pass  # Never let logging crash the server


# ------------------------------------------------------------------ #
# Entry point
# ------------------------------------------------------------------ #
if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))

    server = HTTPServer(("", PORT), MapAPIHandler)
    print(f"")
    print(f"  Interactive Map Server")
    print(f"  -----------------------------------------")
    print(f"  Listening on  : http://localhost:{PORT}")
    print(f"  Pins storage  : {PINS_FILE}")
    print(f"  Serve root    : {os.getcwd()}")
    print(f"  -----------------------------------------")
    print(f"  Press Ctrl+C to stop")
    print(f"")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  🛑  Server stopped.")
        sys.exit(0)
