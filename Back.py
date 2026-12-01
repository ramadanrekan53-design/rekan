import sqlite3, json
from http.server import SimpleHTTPRequestHandler, HTTPServer

def db():
    c = sqlite3.connect("Data.db")
    c.row_factory = sqlite3.Row
    return c

with db() as c:
    c.execute("""CREATE TABLE IF NOT EXISTS students(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT, class TEXT, score REAL)""")

class H(SimpleHTTPRequestHandler):
    def send_json(self, data, code=200):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/students":
            with db() as c:
                rows = c.execute("SELECT * FROM students ORDER BY id DESC")
                self.send_json([dict(r) for r in rows])
        else:
            if self.path == "/":
                self.path = "/s1.html"
            super().do_GET()

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        d = json.loads(self.rfile.read(n) or b"{}")
        with db() as c:
            c.execute("INSERT INTO students(name,class,score) VALUES(?,?,?)",
                      (d["name"], d["class"], d["score"]))
        self.send_json({"ok": True}, 201)

    def do_DELETE(self):
        sid = self.path.rsplit("/", 1)[-1]
        with db() as c:
            c.execute("DELETE FROM students WHERE id=?", (sid,))
        self.send_json({"ok": True})

print("Open http://localhost:8000")
HTTPServer(("0.0.0.0", 8000), H).serve_forever()