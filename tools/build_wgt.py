# Збирає непідписаний пакет .wgt для Samsung (Tizen). Підписує його Apps2Samsung під час встановлення.
#   python3 tools/build_wgt.py [out_dir]   — у dist/ (за замовчуванням)
# Готовий файл викладається в реліз на GitHub.
# У пакет ідуть: samsung/config.xml (у корінь), уся тека app/ (крім appinfo.json — він для LG)
# і сервіс: service/fetch.js + service/tizen.js + service/cacert.js (кореневі сертифікати).
import os, sys, zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
out_dir = os.path.join(ROOT, sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, 'dist')


def files():
    yield 'config.xml', os.path.join(ROOT, 'samsung', 'config.xml')
    app = os.path.join(ROOT, 'app')
    for root, dirs, names in os.walk(app):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        for n in sorted(names):
            if n.startswith('.') or (root == app and n == 'appinfo.json'):
                continue
            path = os.path.join(root, n)
            yield os.path.relpath(path, app).replace(os.sep, '/'), path
    for n in ('fetch.js', 'tizen.js', 'cacert.js'):
        yield 'service/' + n, os.path.join(ROOT, 'service', n)


os.makedirs(out_dir, exist_ok=True)
# Ім'я без версії, щоб посилання releases/latest/download у README не змінювалось (версія — у config.xml).
out = os.path.join(out_dir, 'RezkaTV-samsung.wgt')
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for arc, path in files():
        info = zipfile.ZipInfo(arc, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, open(path, 'rb').read())
print(out, os.path.getsize(out))
