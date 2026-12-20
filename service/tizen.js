/*
 * Фоновий сервіс Rezka TV для Samsung (Tizen).
 * На Tizen сторінка не має luna-шини, тому сервіс піднімає маленький HTTP-сервер
 * лише на 127.0.0.1 (з інших пристроїв мережі він недоступний), а сторінка шле
 * йому той самий JSON, що й сервісу webOS чи tools/dev_server.py:
 *   POST http://127.0.0.1:8742/svc/request  { url, method, headers, body }
 * Саму роботу робить спільний fetch.js.
 */
var http = require('http');
var fetch = require('./fetch.js');

var PORT = 8742;
var server = null;

function send(res, code, obj) {
    var body = JSON.stringify(obj);
    res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    res.end(body);
}

function start() {
    if (server) return;
    server = http.createServer(function (req, res) {
        if (req.method === 'OPTIONS') return send(res, 204, {});
        if (req.url === '/ping') return send(res, 200, { ok: true });
        if (req.method === 'GET' && /^\/diag(\?|$)/.test(req.url)) {
            var m = /[?&]u=([^&]*)/.exec(req.url);
            return fetch.diag(m ? decodeURIComponent(m[1]) : null, function (o) { send(res, 200, o); });
        }
        if (req.method !== 'POST' || req.url !== '/svc/request') return send(res, 404, { returnValue: false, errorText: 'not found' });
        var chunks = [];
        req.on('data', function (c) { chunks.push(c); });
        req.on('end', function () {
            var p;
            try { p = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return send(res, 400, { returnValue: false, errorText: 'bad json' }); }
            // Помилка в обробці одного запиту не повинна валити весь сервіс.
            var answered = false;
            function reply(out) { if (!answered) { answered = true; send(res, 200, out); } }
            try { fetch.handle(p, reply); }
            catch (e) { reply({ returnValue: false, errorText: 'service: ' + String(e && e.message || e) }); }
        });
    });
    // Порт уже зайнятий — значить, сервіс уже працює (наприклад, після автоперезапуску).
    server.on('error', function () { server = null; });
    server.listen(PORT, '127.0.0.1');
}

// Виняток в асинхронному колбеку інакше завершує процес сервісу, і auto-restart його
// не піднімає: сторінка бачить лише «Сервіс не відповідає». Краще втратити один запит
// (сторінка дочекається тайм-ауту), ніж усі.
process.on('uncaughtException', function (e) { console.error('[rezka-service]', e && e.stack || e); });

start();

module.exports = {
    onStart: start,
    onRequest: start,
    onExit: function () { if (server) server.close(); server = null; },
    onStop: function () { if (server) server.close(); server = null; }
};
