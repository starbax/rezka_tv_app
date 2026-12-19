# Python-версія dev-server.ps1 для Mac: роздає теку app і виконує /svc/request.
# python3 tools/dev_server.py [appDir] [port]   (за замовчуванням: app поруч із tools, порт 8765)
import sys, os, json, gzip, zlib, http.client, mimetypes
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit, urljoin, unquote

ROOT = os.path.realpath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app'))
PORT = int(os.environ.get('PORT') or (sys.argv[2] if len(sys.argv) > 2 else 8765))


def upstream(p):
    url, method, body = p['url'], p.get('method') or 'GET', p.get('body')
    hdrs = p.get('headers') or {}
    cookie = hdrs.get('Cookie', '')
    set_cookies = []
    for _ in range(7):
        u = urlsplit(url)
        conn = (http.client.HTTPSConnection if u.scheme == 'https' else http.client.HTTPConnection)(u.netloc, timeout=20)
        h = {k: v for k, v in hdrs.items() if k != 'Cookie' and not (k == 'Content-Type' and method == 'GET')}
        if cookie:
            h['Cookie'] = cookie
        h['Accept-Encoding'] = 'gzip, deflate'
        data = body.encode('utf-8') if body and method != 'GET' else None
        conn.request(method, (u.path or '/') + ('?' + u.query if u.query else ''), body=data, headers=h)
        r = conn.getresponse()
        for c in r.headers.get_all('Set-Cookie') or []:
            set_cookies.append(c)
            first = c.split(';')[0].strip()
            if '=' in first and not any(ch in first.split('=')[0] for ch in ' ,'):
                cookie = cookie + '; ' + first if cookie else first
        loc = r.headers.get('Location')
        if 300 <= r.status < 400 and loc:
            r.read(); conn.close()
            url = urljoin(url, loc)
            if r.status not in (307, 308):
                method, body = 'GET', None
            continue
        raw = r.read(); conn.close()
        enc = r.headers.get('Content-Encoding', '')
        if enc == 'gzip':
            raw = gzip.decompress(raw)
        elif enc == 'deflate':
            raw = zlib.decompress(raw)
        return {'returnValue': True, 'status': r.status, 'body': raw.decode('utf-8', 'replace'),
                'setCookie': set_cookies, 'finalUrl': url}
    return {'returnValue': False, 'errorText': 'too many redirects'}


class H(BaseHTTPRequestHandler):
    def _send(self, code, ctype, data):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Cache-Control', 'no-store')
        # CORS — щоб ним можна було замінити сервіс Samsung (сторінка звертається до 127.0.0.1 з іншого джерела).
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self._send(204, 'text/plain', b'')

    def do_POST(self):
        if urlsplit(self.path).path != '/svc/request':
            return self._send(404, 'text/plain', b'not found')
        p = {}
        try:
            p = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))).decode('utf-8'))
            if not str(p.get('url', '')).startswith(('http://', 'https://')):
                raise ValueError('bad url')
            out = upstream(p)
        except Exception as e:
            out = {'returnValue': False, 'errorText': str(e)}
        print(p.get('method'), p.get('url'), '->', out.get('status'), flush=True)
        self._send(200, 'application/json; charset=utf-8', json.dumps(out).encode('utf-8'))

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path == '/':
            path = '/index.html'
        f = os.path.realpath(os.path.join(ROOT, path.lstrip('/')))
        if not f.startswith(ROOT) or not os.path.isfile(f):
            return self._send(404, 'text/plain', b'not found')
        ctype = mimetypes.guess_type(f)[0] or 'application/octet-stream'
        if ctype.startswith('text/') or ctype.endswith('javascript'):
            ctype += '; charset=utf-8'
        with open(f, 'rb') as fh:
            self._send(200, ctype, fh.read())

    def log_message(self, *a):
        pass


print('dev server', ROOT, 'http://localhost:%d/' % PORT, flush=True)
ThreadingHTTPServer(('localhost', PORT), H).serve_forever()
