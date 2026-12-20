# Мінімальний клієнт Chrome DevTools Protocol для веб-застосунку на телевізорі (без сторонніх бібліотек).
#   python3 cdp.py <app-id-substring> eval '<js>'         — виконати JS (можна з await), вивести результат
#   python3 cdp.py <app> keys 39,39,13 [delay_ms]         — натиснути кнопки пульта (keyCode)
#   python3 cdp.py <app> shot <file.png>                  — знімок екрана сторінки
# Адреса телевізора — TV_IP у середовищі або в tools/tv.local (див. tv.local.example).
import base64, json, os, socket, struct, sys, time, urllib.request


def tv_ip():
    ip = os.environ.get('TV_IP')
    conf = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tv.local')
    if not ip and os.path.exists(conf):
        for line in open(conf, encoding='utf-8'):
            k, _, v = line.strip().partition('=')
            if k == 'TV_IP':
                ip = v.strip().strip('"\'')
    if not ip:
        raise SystemExit('Не задано адресу телевізора: створіть tools/tv.local (див. tv.local.example)')
    return ip


# Порт налагодження: 9998 на LG; на Samsung його називає `sdb shell 0 debug <app>` (CDP_PORT=...).
TV = tv_ip() + ':' + os.environ.get('CDP_PORT', '9998')


class WS:
    def __init__(self, url):
        hostport, path = url[len('ws://'):].split('/', 1)
        host, port = hostport.split(':')
        self.s = socket.create_connection((host, int(port)), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                        'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, hostport, key)).encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            buf += self.s.recv(4096)
        if b' 101 ' not in buf.split(b'\r\n')[0]:
            raise RuntimeError(buf[:200])
        self.rest = buf.split(b'\r\n\r\n', 1)[1]
        self.n = 0

    def _read(self, n):
        while len(self.rest) < n:
            chunk = self.s.recv(65536)
            if not chunk:
                raise EOFError
            self.rest += chunk
        d, self.rest = self.rest[:n], self.rest[n:]
        return d

    def send(self, obj):
        data = json.dumps(obj).encode()
        hdr = bytearray([0x81])
        if len(data) < 126:
            hdr.append(0x80 | len(data))
        elif len(data) < 65536:
            hdr.append(0x80 | 126); hdr += struct.pack('>H', len(data))
        else:
            hdr.append(0x80 | 127); hdr += struct.pack('>Q', len(data))
        mask = os.urandom(4)
        self.s.sendall(bytes(hdr) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        msg = b''
        while True:
            b1, b2 = self._read(2)
            ln = b2 & 0x7f
            if ln == 126:
                ln = struct.unpack('>H', self._read(2))[0]
            elif ln == 127:
                ln = struct.unpack('>Q', self._read(8))[0]
            msg += self._read(ln)
            if b1 & 0x80:
                return json.loads(msg.decode('utf-8'))

    def call(self, method, params=None):
        self.n += 1
        my = self.n
        self.send({'id': my, 'method': method, 'params': params or {}})
        while True:
            r = self.recv()
            if r.get('id') == my:
                if 'error' in r:
                    raise RuntimeError(r['error'])
                return r['result']


def connect(match):
    pages = json.load(urllib.request.urlopen('http://%s/json/list' % TV, timeout=10))
    for p in pages:
        if match in p['url'] and p.get('webSocketDebuggerUrl'):
            return WS(p['webSocketDebuggerUrl'])
    raise SystemExit('page not found: %s' % [p['url'] for p in pages])


def main():
    app, cmd = sys.argv[1], sys.argv[2]
    ws = connect(app)
    if cmd == 'eval':
        expr = sys.argv[3]
        r = ws.call('Runtime.evaluate', {'expression': '(async function(){ return (' + expr + '); })()',
                                         'awaitPromise': True, 'returnByValue': True})
        if r.get('exceptionDetails'):
            print('EXCEPTION', json.dumps(r['exceptionDetails'], ensure_ascii=False)[:1500])
        else:
            print(json.dumps(r['result'].get('value'), ensure_ascii=False, indent=1))
    elif cmd == 'keys':
        delay = int(sys.argv[4]) / 1000.0 if len(sys.argv) > 4 else 0.35
        for k in sys.argv[3].split(','):
            code = int(k)
            ws.call('Input.dispatchKeyEvent', {'type': 'rawKeyDown', 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code})
            ws.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code})
            time.sleep(delay)
        print('ok')
    elif cmd == 'shot':
        r = ws.call('Page.captureScreenshot', {'format': 'jpeg', 'quality': 80})
        open(sys.argv[3], 'wb').write(base64.b64decode(r['data']))
        print(sys.argv[3])


main()
