/*
 * Сховище налаштувань і мережевий шар.
 * На телевізорі запити йдуть через фоновий сервіс застосунку: на LG — luna-шиною,
 * на Samsung — HTTP-запитом до сервісу на 127.0.0.1. На ПК під час розробки —
 * через tools/dev_server.py або dev-server.ps1. Скрізь той самий JSON-контракт.
 * Весь код на ES5: старі webOS мають дуже старий Chromium.
 */
var Store = {
    get: function (key, def) {
        try {
            var v = localStorage.getItem('rz_' + key);
            return v === null ? def : JSON.parse(v);
        } catch (e) { return def; }
    },
    set: function (key, val) {
        try { localStorage.setItem('rz_' + key, JSON.stringify(val)); } catch (e) {}
    }
};

var Net = (function () {
    var SERVICE = 'luna://com.homebrew.rezkatv.service/request';
    // Чесно представляємось окремим застосунком, а не браузером.
    var UA = 'RezkaTV/1.0 (TV app)';
    var isTizen = !!window.tizen;
    var isDev = !isTizen && /^https?:$/.test(location.protocol);
    var TIZEN_SERVICE = 'http://127.0.0.1:8742/svc/request';
    var pending = [];
    var AUTH = 'AUTH_REQUIRED'; // значення помилки «сайт вимагає входу»

    function domain() { return Store.get('domain', 'rezka.ag'); }

    function cookieHeader() {
        var jar = Store.get('cookies', {}), out = [], k;
        for (k in jar) if (jar.hasOwnProperty(k)) out.push(k + '=' + jar[k]);
        return out.join('; ');
    }

    function absorb(setCookie) {
        if (!setCookie || !setCookie.length) return;
        var jar = Store.get('cookies', {}), i, first, eq, name, val;
        for (i = 0; i < setCookie.length; i++) {
            first = String(setCookie[i]).split(';')[0].replace(/^\s+|\s+$/g, '');
            eq = first.indexOf('=');
            if (eq < 1) continue;
            name = first.substr(0, eq);
            val = first.substr(eq + 1);
            if (/[\s,]/.test(name)) continue; // уламок дати з "expires=..., ..."
            if (val === '' || val === 'deleted') delete jar[name];
            else jar[name] = val;
        }
        Store.set('cookies', jar);
    }

    function viaDevServer(params, cb) {
        var x = new XMLHttpRequest();
        x.open('POST', '/svc/request', true);
        x.setRequestHeader('Content-Type', 'application/json');
        x.timeout = 30000;
        x.onload = function () {
            var res;
            try { res = JSON.parse(x.responseText); } catch (e) { return cb('Некоректна відповідь dev-сервера'); }
            cb(null, res);
        };
        x.onerror = x.ontimeout = function () { cb('Немає зв’язку з dev-сервером'); };
        x.send(JSON.stringify(params));
    }

    // Samsung: сервіс із того самого пакета запускаємо на старті й щоразу, коли він не відповідає.
    function startTizenService() {
        try {
            var pkg = tizen.application.getCurrentApplication().appInfo.packageId;
            tizen.application.launchAppControl(
                new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service'),
                pkg + '.RezkaService', function () {}, function () {});
        } catch (e) {}
    }
    if (isTizen) startTizenService();

    function viaTizen(params, cb, tries) {
        var x = new XMLHttpRequest();
        tries = tries || 0;
        x.open('POST', TIZEN_SERVICE, true);
        x.setRequestHeader('Content-Type', 'text/plain');
        x.timeout = 30000;
        x.onload = function () {
            var res;
            try { res = JSON.parse(x.responseText); } catch (e) { return cb('Некоректна відповідь сервісу'); }
            cb(null, res);
        };
        // Сервіс ще стартує (перший запуск після ввімкнення ТВ) — пробуємо ще кілька разів.
        x.onerror = function () {
            if (tries >= 10) return cb('Сервіс не відповідає');
            if (tries === 0 || tries === 5) startTizenService();
            setTimeout(function () { viaTizen(params, cb, tries + 1); }, 600);
        };
        x.ontimeout = function () { cb('Сервіс не відповідає'); };
        x.send(JSON.stringify(params));
    }

    function viaService(params, cb) {
        var Bridge = window.WebOSServiceBridge || window.PalmServiceBridge;
        if (!Bridge) return cb('Сервісна шина webOS недоступна');
        var bridge = new Bridge(), done = false;
        pending.push(bridge); // щоб збирач сміття не прибрав міст до відповіді
        function finish(err, res) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            var i = pending.indexOf(bridge);
            if (i >= 0) pending.splice(i, 1);
            cb(err, res);
        }
        var timer = setTimeout(function () { finish('Сервіс не відповідає'); }, 30000);
        bridge.onservicecallback = function (msg) {
            var res;
            try { res = JSON.parse(msg); } catch (e) { return finish('Некоректна відповідь сервісу'); }
            finish(null, res);
        };
        bridge.call(SERVICE, JSON.stringify(params));
    }

    function encodeForm(data) {
        var out = [], k;
        for (k in data) {
            if (data.hasOwnProperty(k) && data[k] !== undefined && data[k] !== null) {
                out.push(encodeURIComponent(k) + '=' + encodeURIComponent(data[k]));
            }
        }
        return out.join('&');
    }

    // cb(err, text)
    function request(method, url, data, cb) {
        var base = 'https://' + domain();
        if (url.charAt(0) === '/') url = base + url;
        var headers = { 'User-Agent': UA, 'Accept': '*/*', 'Referer': base + '/' };
        var cookies = cookieHeader();
        if (cookies) headers.Cookie = cookies;
        var body = null;
        if (data) {
            body = encodeForm(data);
            headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
            headers['X-Requested-With'] = 'XMLHttpRequest';
        }
        var params = { url: url, method: method, headers: headers, body: body };
        (isTizen ? viaTizen : isDev ? viaDevServer : viaService)(params, function (err, res) {
            if (err) return cb(err);
            if (!res || res.returnValue === false) {
                var et = (res && res.errorText) || 'невідома';
                // Сертифікат на чуже ім'я або обрив з'єднання — типова ознака блокування провайдером.
                if (/altnames|ECONNREFUSED|ECONNRESET|ENOTFOUND/i.test(et)) {
                    return cb('Сайт ' + domain() + ' недоступний або заблокований у вашій мережі — вкажіть інше дзеркало (' + et + ')');
                }
                // Сертифікат не пройшов перевірку: це може бути й заглушка провайдера,
                // і застарілі кореневі сертифікати на пристрої.
                if (/certificate|issuer|CERT_|self.signed/i.test(et)) {
                    return cb('Не вдалося перевірити сертифікат сайту ' + domain() + ' — можливо, його блокує провайдер; спробуйте інше дзеркало (' + et + ')');
                }
                return cb('Помилка мережі: ' + et);
            }
            absorb(res.setCookie);
            var text = res.body || '';
            if (/anubis/i.test(text.substr(0, 3000)) && text.indexOf('b-content') < 0) {
                return cb('Сайт вимагає перевірку «не бот» — спробуйте інше дзеркало');
            }
            // Деякі дзеркала замість будь-якої сторінки віддають форму входу.
            if (/id="loginForm"/.test(text) && text.indexOf('member_user_id') < 0 && text.indexOf('b-content__inline') < 0) {
                return cb(AUTH);
            }
            if (res.status === 451) return cb('Сайт ' + domain() + ' заблоковано у вашій мережі — вкажіть інше дзеркало');
            if (res.status >= 400) return cb('Сайт відповів помилкою ' + res.status);
            cb(null, text);
        });
    }

    return {
        AUTH: AUTH,
        get: function (url, cb) { request('GET', url, null, cb); },
        post: function (url, data, cb) { request('POST', url, data, cb); },
        clearCookies: function () { Store.set('cookies', {}); },
        domain: domain
    };
})();
