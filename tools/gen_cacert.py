# Генерує service/cacert.js — масив PEM-рядків кореневих сертифікатів для фонового сервісу.
#   python3 tools/gen_cacert.py [bundle.pem]
# Без аргументу бере /etc/ssl/cert.pem (macOS/Linux). Для відтворюваних релізів краще
# завантажити набір Mozilla з https://curl.se/ca/cacert.pem і передати його шлях.
import datetime, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
src = sys.argv[1] if len(sys.argv) > 1 else '/etc/ssl/cert.pem'
pem = open(src, encoding='ascii', errors='ignore').read()
certs = re.findall(r'-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----', pem)
if not any('MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAw' in c for c in certs):
    raise SystemExit('У наборі немає ISRG Root X1 — сайти на Let\'s Encrypt не працюватимуть')

lines = [
    '/*',
    ' * Актуальні кореневі сертифікати для фонового сервісу (див. fetch.js).',
    ' * Вбудований Node.js старих телевізорів (Samsung 2019: Node 4.4.3, OpenSSL 1.0.2)',
    ' * не має ISRG Root X1, тому сайти на Let\'s Encrypt без цього набору не відкриваються.',
    ' * Згенеровано tools/gen_cacert.py %s з %s, сертифікатів: %d.' % (datetime.date.today(), os.path.basename(src), len(certs)),
    ' */',
    'module.exports = [',
]
lines += ['    ' + json.dumps(c.replace('\r', '')) + (',' if i < len(certs) - 1 else '') for i, c in enumerate(certs)]
lines.append('];')
out = os.path.join(ROOT, 'service', 'cacert.js')
open(out, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print(out, len(certs))
