# Збирає .ipk для webOS так само, як `ares-package --no-minify app service -o dist`.
# python3 build_ipk.py <project_dir> <out_dir>
import io, json, os, sys, tarfile, time

proj, out_dir = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
app_dir, svc_dir = os.path.join(proj, 'app'), os.path.join(proj, 'service')
info = json.load(open(os.path.join(app_dir, 'appinfo.json'), encoding='utf-8'))
app_id, version = info['id'], info.get('version', '1.0.0')
svc_id = json.load(open(os.path.join(svc_dir, 'services.json'), encoding='utf-8'))['id']
now = int(time.time())


def add_dir(tar, arc):
    ti = tarfile.TarInfo(arc + '/')
    ti.type, ti.mode, ti.mtime = tarfile.DIRTYPE, 0o777, now
    tar.addfile(ti)


def add_bytes(tar, arc, data):
    ti = tarfile.TarInfo(arc)
    ti.size, ti.mode, ti.mtime = len(data), 0o666, now
    tar.addfile(ti, io.BytesIO(data))


def add_tree(tar, src, arc):
    total = 0
    add_dir(tar, arc)
    for root, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        rel = os.path.relpath(root, src)
        base = arc if rel == '.' else arc + '/' + rel.replace(os.sep, '/')
        if rel != '.':
            add_dir(tar, base)
        for f in sorted(files):
            if f.startswith('.'):
                continue
            data = open(os.path.join(root, f), 'rb').read()
            total += len(data)
            add_bytes(tar, base + '/' + f, data)
    return total


data_buf = io.BytesIO()
with tarfile.open(fileobj=data_buf, mode='w:gz', format=tarfile.GNU_FORMAT) as t:
    for d in ('usr', 'usr/palm', 'usr/palm/applications', 'usr/palm/packages', 'usr/palm/services'):
        add_dir(t, d)
    size = add_tree(t, app_dir, 'usr/palm/applications/' + app_id)
    size += add_tree(t, svc_dir, 'usr/palm/services/' + svc_id)
    pkg = json.dumps({'id': app_id, 'version': version, 'app': app_id, 'services': [svc_id]}, indent=2).encode()
    add_dir(t, 'usr/palm/packages/' + app_id)
    add_bytes(t, 'usr/palm/packages/%s/packageinfo.json' % app_id, pkg)

control = ('Package: %s\nVersion: %s\nSection: misc\nPriority: optional\nArchitecture: all\n'
           'Installed-Size: %d\nMaintainer: N/A <nobody@example.com>\nDescription: This is a webOS application.\n'
           'webOS-Package-Format-Version: 2\nwebOS-Packager-Version: x.y.x\n') % (app_id, version, size)
ctl_buf = io.BytesIO()
with tarfile.open(fileobj=ctl_buf, mode='w:gz', format=tarfile.GNU_FORMAT) as t:
    add_bytes(t, 'control', control.encode())


def ar_member(name, data):
    hdr = '%-16s%-12d%-6d%-6d%-8s%-10d`\n' % (name, now, 0, 0, '100644', len(data))
    return hdr.encode() + data + (b'\n' if len(data) % 2 else b'')


os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, '%s_%s_all.ipk' % (app_id, version))
with open(out, 'wb') as f:
    f.write(b'!<arch>\n')
    f.write(ar_member('debian-binary', b'2.0\n'))
    f.write(ar_member('control.tar.gz', ctl_buf.getvalue()))
    f.write(ar_member('data.tar.gz', data_buf.getvalue()))
print(out, os.path.getsize(out))
