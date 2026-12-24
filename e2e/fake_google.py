"""A stand-in for Google's token address, for tests only (GOOGLE_TOKEN_URL=http://localhost:8765/token): the code
"good-<name>" answers with a signed-in Google account <name>@gmail.com; anything else is refused."""
import base64
import json
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs

CLIENT = "e2e-client.apps.googleusercontent.com"


def enc(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        form = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
        code = form.get("code", [""])[0]
        if not code.startswith("good-") or form.get("client_id", [""])[0] != CLIENT:
            self.send_response(400); self.end_headers(); self.wfile.write(b'{"error":"invalid_grant"}'); return
        name = code[5:]
        claims = {"iss": "https://accounts.google.com", "aud": CLIENT, "exp": time.time() + 600, "email": f"{name}@gmail.com",
                  "email_verified": True, "given_name": name.capitalize(), "family_name": "Google"}
        body = json.dumps({"id_token": f"{enc({'alg': 'RS256'})}.{enc(claims)}.sig"}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8765), H).serve_forever()
