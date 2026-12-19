#!/bin/sh
# Збирання й встановлення на телевізор з Mac або Linux — без ares-cli і Node, лише python3 і ssh.
#   tools/tv.sh build      — зібрати .ipk у dist/
#   tools/tv.sh install    — зібрати, залити на ТВ, встановити й запустити
#   tools/tv.sh launch     — запустити на ТВ
#   NOLAUNCH=1 tools/tv.sh install   — встановити без запуску
# Адреса телевізора — у tools/tv.local (див. tv.local.example) або в змінній TV_IP.
# Перед install/launch розблокуйте ключ Developer Mode (діє 2 години):  ssh-add -t 2h ~/.ssh/tv_webos
set -e
TOOLS=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$TOOLS")
[ -f "$TOOLS/tv.local" ] && . "$TOOLS/tv.local"

need_tv() {
    [ -n "$TV_IP" ] || { echo "Не задано адресу телевізора: створіть tools/tv.local (див. tv.local.example)" >&2; exit 1; }
}
ssh_tv() { ssh -F "$TOOLS/ssh_config" -o "HostName=$TV_IP" tv "$@"; }

APPINFO="$ROOT/app/appinfo.json"
APP_ID=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$APPINFO")
VERSION=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("version","1.0.0"))' "$APPINFO")
IPK="${APP_ID}_${VERSION}_all.ipk"

# Відповідь служби luna-send-pub приходить лише в режимі підписки (-i), тому ловимо її у файл.
luna() {
    ssh_tv "O=/media/developer/temp/luna.log; rm -f \$O; /usr/bin/luna-send-pub -i '$1' '$2' > \$O 2>&1 & P=\$!; i=0; \
          while [ \$i -lt ${3:-5} ]; do if grep -q -e '$4' \$O 2>/dev/null; then break; fi; sleep 1; i=\$((i+1)); done; \
          kill \$P 2>/dev/null; cat \$O; rm -f \$O"
}

build() {
    python3 "$TOOLS/build_ipk.py" "$ROOT" "$ROOT/dist"
}

install() {
    need_tv
    build
    echo "== Заливаю $IPK"
    ssh_tv "cat > /media/developer/temp/$IPK" < "$ROOT/dist/$IPK"
    echo "== Встановлюю"
    state=$(luna luna://com.webos.appInstallService/dev/install \
        "{\"id\":\"com.ares.defaultName\",\"ipkUrl\":\"/media/developer/temp/$IPK\",\"subscribe\":true}" 120 '"installed"\|failed\|errorCode' \
        | grep -o '"state":"[^"]*"\|"errorText":"[^"]*"' | tail -1)
    ssh_tv "rm -f /media/developer/temp/$IPK"
    echo "   $state"
    case "$state" in *'"installed"'*) ;; *) echo "Встановлення не вдалося" >&2; exit 1 ;; esac
    [ -n "$NOLAUNCH" ] || launch
}

launch() {
    need_tv
    echo "== Запускаю $APP_ID"
    luna luna://com.webos.applicationManager/launch "{\"id\":\"$APP_ID\"}" 5 'returnValue'
    echo
}

case "$1" in
    build|install|launch) "$1" ;;
    *) sed -n '2,8p' "$0"; exit 1 ;;
esac
