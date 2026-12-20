/*
 * Спільна частина фонового сервісу для LG (webOS) і Samsung (Tizen):
 * HTTP-запит до сайту від імені застосунку з власним User-Agent і cookies,
 * ручні редиректи (щоб зібрати всі Set-Cookie) і пошук адреси сайту через
 * DNS-over-HTTPS. Сторінка застосунку цього не вміє: браузер не дає задати
 * User-Agent і Cookie, а DNS бере в провайдера.
 * Код навмисно на ES5 — на старих телевізорах дуже старий Node.js.
 */
var http = require('http');
var https = require('https');
var urlm = require('url');
var zlib = require('zlib');
var dns = require('dns');

/* ================= Кореневі сертифікати =================
 * Вбудований Node.js старих телевізорів (Samsung 2019: Node 4.4.3, OpenSSL 1.0.2) має
 * застарілий набір кореневих сертифікатів без ISRG Root X1, тож сайти на сертифікатах
 * Let's Encrypt не проходять перевірку («unable to get local issuer certificate»).
 * Тому всі HTTPS-запити сервісу йдуть через агент з актуальним набором із cacert.js
 * (його генерує tools/gen_cacert.py). Перевірка сертифіката лишається ввімкненою.
 * Набір передається саме через `ca`: `secureContext` Node 4 мовчки ігнорує. `ca` повністю
 * замінює вбудований набір, тому cacert.js містить усі корені, а не лише нові.
 * На Node 4 `ca` розбирається заново для кожного TLS-з'єднання, тож агент тримає
 * з'єднання відкритими (keepAlive), щоб не робити цього на кожен запит. */
var CA = [], caError = null;
try { CA = require('./cacert.js') || []; } catch (e) { CA = []; caError = String(e && e.message || e); }
var tlsAgent = new https.Agent(CA.length ? { ca: CA, keepAlive: true, maxSockets: 6 } : { keepAlive: true, maxSockets: 6 });
var plainAgent = new http.Agent({ keepAlive: true, maxSockets: 6 });

function toBuffer(str) {
    // У Node < 4.5 (Samsung 2019: Node 4.4.3) Buffer.from — це успадкований Uint8Array.from
    // з іншим підписом: Buffer.from(str, 'utf8') кидає TypeError і валить сервіс на кожному POST.
    if (typeof Buffer.from === 'function' && Buffer.from !== Uint8Array.from) return Buffer.from(str, 'utf8');
    return new Buffer(str, 'utf8');
}

/* ================= DNS через HTTPS =================
 * Провайдери блокують сайт підміною DNS: замість справжньої адреси віддають
 * заглушку («451»). Тому адресу сайту служба дізнається сама — через
 * DNS-over-HTTPS у Cloudflare, запасний варіант — Google. З'єднання й перевірка
 * сертифіката лишаються звичайними: на справжнє ім'я сайту, тож підмінити сайт
 * клоном так не вийде. Якщо обидва сервіси недоступні, працює DNS телевізора.
 * Сервіси вказано IP-адресами, щоб їх самих не треба було шукати через DNS. */
var DOH = [
    { host: '1.1.1.1', path: '/dns-query?type=A&name=' },
    { host: '8.8.8.8', path: '/resolve?type=A&name=' }
];
var DOH_HEDGE = 1500;     // Google питаємо, якщо Cloudflare мовчить довше
var DOH_LIMIT = 4000;     // загальна межа очікування відповіді
var DOH_PAUSE = 120000;   // DoH не відповів зовсім — стільки часу його не чекаємо
var dnsCache = {};        // ім'я → { ip, until }
var dnsWait = {};         // ім'я → колбеки, поки запит до DoH ще йде
var dohDownUntil = 0;

// Один запит до одного DoH-сервісу. cb(err, ip, ttl, replied) — рівно один раз;
// replied = true, якщо сервіс відповів (хай навіть без адреси).
function dohAsk(s, host, reqs, cb) {
    var finished = false;
    function fin(err, ip, ttl, replied) {
        if (finished) return;
        finished = true;
        cb(err, ip, ttl, replied);
    }
    var req = https.request({
        hostname: s.host, port: 443, method: 'GET', agent: tlsAgent,
        path: s.path + encodeURIComponent(host),
        headers: { 'Accept': 'application/dns-json' }
    }, function (res) {
        var chunks = [];
        res.on('data', function (c) { chunks.push(c); });
        res.on('error', function (e) { fin(e); });
        res.on('end', function () {
            var j = null, a, k;
            try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { j = null; }
            a = (j && j.Status === 0 && j.Answer) || [];
            for (k = 0; k < a.length; k++) {
                if (a[k].type === 1 && /^\d+\.\d+\.\d+\.\d+$/.test(a[k].data)) return fin(null, a[k].data, a[k].TTL, true);
            }
            fin(new Error('немає адреси'), null, 0, !!j);
        });
    });
    req.on('error', function (e) { fin(e); });
    reqs.push(req);
    req.end();
}

// Cloudflare першим; Google — якщо Cloudflare помилився або мовчить DOH_HEDGE мс.
function dohQuery(host, cb) {
    var finished = false, started = 0, pending = 0, replied = false, reqs = [], hedge, limit;
    function fin(err, ip, ttl) {
        if (finished) return;
        finished = true;
        clearTimeout(hedge);
        clearTimeout(limit);
        for (var k = 0; k < reqs.length; k++) reqs[k].abort();
        cb(err, ip, ttl, replied);
    }
    function start() {
        if (finished || started >= DOH.length) return;
        pending++;
        dohAsk(DOH[started++], host, reqs, function (err, ip, ttl, rep) {
            pending--;
            if (rep) replied = true;
            if (!err) return fin(null, ip, ttl);
            if (started < DOH.length) start();
            else if (!pending) fin(err);
        });
    }
    start();
    hedge = setTimeout(start, DOH_HEDGE);
    limit = setTimeout(function () { fin(new Error('DoH не відповів')); }, DOH_LIMIT);
}

// Заміна dns.lookup для http/https.request (той самий підпис).
function dohLookup(host, opts, cb) {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    opts = opts || {};
    function answer(fn, ip) {
        if (opts.all) fn(null, [{ address: ip, family: 4 }]);
        else fn(null, ip, 4);
    }
    if (/^[\d.]+$/.test(host) || host.indexOf(':') >= 0 || host === 'localhost') {
        return dns.lookup(host, opts, cb);
    }
    var c = dnsCache[host];
    if (c && c.until > Date.now()) return answer(cb, c.ip);
    if (Date.now() < dohDownUntil) {
        if (c) return answer(cb, c.ip);
        return dns.lookup(host, opts, cb);
    }
    if (dnsWait[host]) { dnsWait[host].push(cb); return; }
    dnsWait[host] = [cb];
    dohQuery(host, function (err, ip, ttl, replied) {
        var list = dnsWait[host], k;
        delete dnsWait[host];
        if (!err) {
            ttl = Math.min(Math.max(ttl || 300, 60), 3600);
            dnsCache[host] = { ip: ip, until: Date.now() + ttl * 1000 };
        } else {
            if (!replied) dohDownUntil = Date.now() + DOH_PAUSE;
            // Краще стара відома адреса, ніж заглушка провайдера.
            if (c) ip = c.ip;
        }
        for (k = 0; k < list.length; k++) {
            if (ip) answer(list[k], ip);
            else dns.lookup(host, opts, list[k]);
        }
    });
}

// Додає cookies із Set-Cookie до рядка заголовка Cookie (для редиректів).
function mergeCookies(cookieHeader, setCookie) {
    var jar = {}, order = [], i, p, eq, name;
    var parts = cookieHeader ? cookieHeader.split(/;\s*/) : [];
    for (i = 0; i < parts.length; i++) {
        eq = parts[i].indexOf('=');
        if (eq < 1) continue;
        name = parts[i].substr(0, eq);
        if (!(name in jar)) order.push(name);
        jar[name] = parts[i].substr(eq + 1);
    }
    for (i = 0; i < setCookie.length; i++) {
        p = setCookie[i].split(';')[0];
        eq = p.indexOf('=');
        if (eq < 1) continue;
        name = p.substr(0, eq).replace(/^\s+/, '');
        if (!(name in jar)) order.push(name);
        jar[name] = p.substr(eq + 1);
    }
    var out = [];
    for (i = 0; i < order.length; i++) out.push(order[i] + '=' + jar[order[i]]);
    return out.join('; ');
}

// Обрив з'єднання, коли запит ще нічого не отримав (зокрема сервер закрив з'єднання,
// яке агент тримав відкритим), — такий запит можна один раз повторити.
function isReset(e) {
    return /ECONNRESET|socket hang up|EPIPE/i.test(String(e && (e.code || '') + ' ' + (e.message || e)));
}

function fetchOnce(opts, cb) {
    var u = urlm.parse(opts.url);
    var isHttp = u.protocol === 'http:';
    var lib = isHttp ? http : https;
    var headers = {}, k, finished = false;
    for (k in opts.headers) if (opts.headers.hasOwnProperty(k)) headers[k] = opts.headers[k];
    headers['Accept-Encoding'] = 'gzip';
    var body = opts.body ? toBuffer(opts.body) : null;
    if (body) headers['Content-Length'] = body.length;

    function done(err, res) {
        if (finished) return;
        finished = true;
        if (err && !opts.retried && !gotResponse && isReset(err)) {
            var again = {}, j;
            for (j in opts) if (opts.hasOwnProperty(j)) again[j] = opts[j];
            again.retried = true;
            return fetchOnce(again, cb);
        }
        cb(err, res);
    }

    var gotResponse = false;
    var req = lib.request({
        hostname: u.hostname,
        port: u.port || (isHttp ? 80 : 443),
        path: u.path,
        method: opts.method || 'GET',
        headers: headers,
        agent: isHttp ? plainAgent : tlsAgent,
        lookup: dohLookup
    }, function (res) {
        gotResponse = true;
        var chunks = [];
        res.on('data', function (c) { chunks.push(c); });
        res.on('error', function (e) { done(e); });
        res.on('end', function () {
            var buf = Buffer.concat(chunks);
            var enc = res.headers['content-encoding'];
            function fin(e, b) {
                if (e) return done(e);
                done(null, { status: res.statusCode, headers: res.headers, body: b.toString('utf8') });
            }
            if (enc === 'gzip') zlib.gunzip(buf, fin);
            else if (enc === 'deflate') zlib.inflate(buf, fin);
            else fin(null, buf);
        });
    });
    req.on('error', function (e) {
        delete dnsCache[u.hostname];   // наступна спроба спитає адресу заново
        done(e);
    });
    req.setTimeout(20000, function () { delete dnsCache[u.hostname]; req.abort(); done(new Error('timeout')); });
    if (body) req.write(body);
    req.end();
}

function fetchFollow(opts, hops, setCookie, cb) {
    fetchOnce(opts, function (err, res) {
        if (err) return cb(err);
        var sc = res.headers['set-cookie'] || [];
        setCookie = setCookie.concat(sc);
        var loc = res.headers.location;
        if (res.status >= 300 && res.status < 400 && loc && hops < 5) {
            var keep = res.status === 307 || res.status === 308;
            var headers = {}, k;
            for (k in opts.headers) if (opts.headers.hasOwnProperty(k)) headers[k] = opts.headers[k];
            headers.Cookie = mergeCookies(headers.Cookie || '', sc);
            if (!headers.Cookie) delete headers.Cookie;
            if (!keep) delete headers['Content-Type'];
            return fetchFollow({
                url: urlm.resolve(opts.url, loc),
                method: keep ? opts.method : 'GET',
                headers: headers,
                body: keep ? opts.body : null
            }, hops + 1, setCookie, cb);
        }
        cb(null, { status: res.status, body: res.body, setCookie: setCookie, finalUrl: opts.url });
    });
}

// Виконує запит у форматі сторінки ({ url, method, headers, body }) і віддає
// відповідь у форматі сторінки ({ returnValue, status, body, setCookie, finalUrl }).
function handle(p, cb) {
    p = p || {};
    if (!p.url || !/^https?:\/\//.test(p.url)) return cb({ returnValue: false, errorText: 'bad url' });
    fetchFollow({ url: p.url, method: p.method || 'GET', headers: p.headers || {}, body: p.body || null }, 0, [],
        function (err, res) {
            if (err) return cb({ returnValue: false, errorText: String(err && err.message || err) });
            res.returnValue = true;
            cb(res);
        });
}

// Діагностика для підтримки (GET http://127.0.0.1:8742/diag?u=<адреса> на Samsung):
// версії Node/OpenSSL, скільки коренів завантажено і чим закінчився запит до сайту.
function diag(url, cb) {
    var out = { node: process.version, openssl: process.versions.openssl, caCount: CA.length, caError: caError };
    var started = Date.now();
    handle({ url: url || 'https://rezka.ag/' }, function (res) {
        out.url = url || 'https://rezka.ag/';
        out.ms = Date.now() - started;
        out.result = res.returnValue ? 'OK ' + res.status : 'ERR ' + res.errorText;
        cb(out);
    });
}

module.exports = { handle: handle, diag: diag };
