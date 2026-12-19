/*
 * Парсер сайту: каталог, пошук, сторінка фільму/серіалу, потоки, вхід.
 * Якщо сайт змінить верстку — правити треба лише цей файл.
 */
var Rezka = (function () {
    function parseDoc(html) { return new DOMParser().parseFromString(html, 'text/html'); }

    function txt(node) {
        return node ? node.textContent.replace(/\s+/g, ' ').replace(/^ | $/g, '') : '';
    }

    // Лишає від адреси тільки шлях, щоб усе працювало з будь-яким дзеркалом.
    function pathOf(u) {
        if (!u) return '';
        var m = u.match(/^https?:\/\/[^\/]+(\/.*)$/);
        return m ? m[1] : u;
    }

    function parseItems(doc) {
        var nodes = doc.querySelectorAll('.b-content__inline_item'), out = [], seen = {}, i, n, a, img, cat, id;
        for (i = 0; i < nodes.length; i++) {
            n = nodes[i];
            id = n.getAttribute('data-id');
            a = n.querySelector('.b-content__inline_item-link a');
            if (!id || !a || seen[id]) continue;
            seen[id] = true;
            img = n.querySelector('img');
            cat = n.querySelector('.cat .entity');
            out.push({
                id: id,
                url: pathOf(n.getAttribute('data-url') || a.getAttribute('href')),
                title: txt(a),
                poster: img ? img.getAttribute('src') : '',
                misc: txt(n.querySelector('.b-content__inline_item-link div')),
                type: txt(cat),
                info: txt(n.querySelector('.info'))
            });
        }
        return out;
    }

    function hasNext(doc) {
        var next = doc.querySelector('.b-navigation__next');
        return !!(next && !(next.parentNode.className || '').match(/no-page/));
    }

    function listPage(url, cb) {
        Net.get(url, function (err, html) {
            if (err) return cb(err);
            var doc = parseDoc(html);
            cb(null, { items: parseItems(doc), more: hasNext(doc) });
        });
    }

    function list(path, page, filter, cb) {
        var url = path + (page > 1 ? 'page/' + page + '/' : '') + (filter ? '?filter=' + filter : '');
        listPage(url, cb);
    }

    function search(q, page, cb) {
        listPage('/search/?do=search&subaction=search&q=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : ''), cb);
    }

    function parseEpisodes(root) {
        var seasons = [], episodes = {}, i, n, s;
        var sn = root.querySelectorAll('.b-simple_season__item');
        for (i = 0; i < sn.length; i++) {
            seasons.push({ id: sn[i].getAttribute('data-tab_id'), name: txt(sn[i]) });
        }
        var en = root.querySelectorAll('.b-simple_episode__item');
        for (i = 0; i < en.length; i++) {
            n = en[i];
            s = n.getAttribute('data-season_id');
            if (!episodes[s]) episodes[s] = [];
            episodes[s].push({ id: n.getAttribute('data-episode_id'), name: txt(n) });
        }
        if (!seasons.length) {
            for (s in episodes) if (episodes.hasOwnProperty(s)) seasons.push({ id: s, name: 'Сезон ' + s });
        }
        return { seasons: seasons, episodes: episodes };
    }

    function fact(info, re) {
        for (var i = 0; i < info.length; i++) if (re.test(info[i].l)) return info[i].v;
        return '';
    }

    // Рейтинг з таблиці на сторінці: { v: '8.4', votes: '155227' } або null.
    function rate(doc, cls) {
        var n = doc.querySelector('.b-post__info_rates.' + cls), v;
        if (!n) return null;
        v = txt(n.querySelector('.bold')).replace(',', '.');
        if (!/^\d+(\.\d+)?$/.test(v) || +v <= 0) return null;
        return { v: v, votes: txt(n.querySelector('i')).replace(/\D/g, '') };
    }

    function details(url, cb) {
        Net.get(url, function (err, html) {
            if (err) return cb(err);
            var doc = parseDoc(html), d = { url: url }, i, n, rows, img, label, favs, ep;
            var m = html.match(/initCDN(Movies|Series)Events\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\w+)/);

            d.title = txt(doc.querySelector('.b-post__title h1'));
            d.orig = txt(doc.querySelector('.b-post__origtitle'));
            img = doc.querySelector('.b-sidecover img');
            d.poster = img ? img.getAttribute('src') : '';
            d.desc = txt(doc.querySelector('.b-post__description_text'));
            d.info = [];
            rows = doc.querySelectorAll('.b-post__info tr');
            for (i = 0; i < rows.length; i++) {
                n = rows[i].querySelectorAll('td');
                if (n.length < 2) continue;
                label = txt(n[0]).replace(/:$/, '');
                if (/В ролях/.test(label)) { d.castText = txt(n[1]); continue; }
                if (/Из серии|Слоган|В переводе|Входит в списки/.test(label)) continue;
                d.info.push({ l: label, v: txt(n[1]) });
            }
            // Окремі поля для сторінки фільму: рейтинги з кількістю голосів, дата, країна, жанр тощо.
            d.rates = { imdb: rate(doc, 'imdb'), kp: rate(doc, 'kp') };
            d.date = fact(d.info, /^Дата выхода/).replace(/\s*года?\s*$/, '');
            d.country = fact(d.info, /^Страна/);
            d.genre = fact(d.info, /^Жанр/);
            d.quality = fact(d.info, /^В качестве/);
            d.age = (fact(d.info, /^Возраст/).match(/\d+\+/) || [''])[0];
            d.duration = fact(d.info, /^Время/);
            d.directors = fact(d.info, /^Режисс/);
            favs = doc.querySelector('#ctrl_favs');
            d.favs = favs ? favs.getAttribute('value') : '';
            // Актори: імена з розмітки сторінки (режисери мають іншу позначку);
            // запасний варіант — текст рядка «В ролях».
            d.cast = [];
            n = doc.querySelectorAll('.person-name-item[itemprop="actor"]');
            for (i = 0; i < n.length; i++) {
                label = txt(n[i]);
                if (label && d.cast.indexOf(label) < 0) d.cast.push(label);
            }
            if (!d.cast.length && d.castText) {
                d.cast = d.castText.replace(/\s+и\s+/g, ', ').split(/\s*,\s*/).filter(function (s) { return !!s; });
            }

            if (!m) {
                d.unavailable = true;
                return cb(null, d);
            }
            d.isSeries = m[1] === 'Series';
            d.id = m[2];
            d.translator = m[3];

            d.translators = [];
            n = doc.querySelectorAll('.b-translator__item');
            for (i = 0; i < n.length; i++) {
                // Українську озвучку сайт позначає прапорцем-картинкою поруч із назвою.
                var flag = n[i].querySelector('img'), trName = (n[i].getAttribute('title') || txt(n[i])).replace(/^\s+|\s+$/g, '');
                var flagInfo = flag ? [flag.getAttribute('title'), flag.getAttribute('alt'), flag.getAttribute('src')].join(' ') : '';
                var isUa = /укр/i.test(trName) || /укр|ukr|(^|[\/_\-. ])ua([\/_\-. ]|$)/i.test(flagInfo);
                d.translators.push({
                    id: n[i].getAttribute('data-translator_id'),
                    name: trName + (isUa && !/укр/i.test(trName) ? ' (укр.)' : ''),
                    ua: isUa,
                    // Преміум-озвучка: без преміум-акаунта сайт віддає замість неї коротку заглушку.
                    prem: /prem/.test(n[i].className),
                    camrip: n[i].getAttribute('data-camrip') || 0,
                    ads: n[i].getAttribute('data-ads') || 0,
                    director: n[i].getAttribute('data-director') || 0
                });
            }
            // Українські озвучки — на початок списку, решта в порядку сайту.
            d.translators = d.translators.filter(function (t) { return t.ua; })
                .concat(d.translators.filter(function (t) { return !t.ua; }));
            if (!d.translators.length) {
                d.translators.push({
                    id: d.translator, name: 'Стандартна',
                    camrip: d.isSeries ? 0 : m[4], ads: d.isSeries ? 0 : m[5], director: d.isSeries ? 0 : (parseInt(m[6], 10) || 0)
                });
            }

            if (d.isSeries) {
                ep = parseEpisodes(doc);
                d.seasons = ep.seasons;
                d.episodes = ep.episodes;
                d.curSeason = m[4];
                d.curEpisode = m[5];
            }
            cb(null, d);
        });
    }

    function ajaxJson(data, cb) {
        Net.post('/ajax/get_cdn_series/?t=' + Date.now(), data, function (err, text) {
            if (err) return cb(err);
            var j;
            try { j = JSON.parse(text); } catch (e) { return cb('Сайт повернув незрозумілу відповідь'); }
            if (!j.success) return cb(j.message ? txt(parseDoc(j.message).body) : 'Сайт відмовив у доступі до відео');
            cb(null, j);
        });
    }

    // Список сезонів і серій для іншої озвучки.
    function episodes(d, tr, cb) {
        ajaxJson({ id: d.id, translator_id: tr.id, favs: d.favs, action: 'get_episodes' }, function (err, j) {
            if (err) return cb(err);
            cb(null, parseEpisodes(parseDoc('<ul>' + (j.seasons || '') + '</ul>' + (j.episodes || ''))));
        });
    }

    // Сайт іноді віддає рядок потоків у «засміченому» base64 (починається з "#h").
    function decodeStreams(s) {
        if (!s || s.charAt(0) !== '#') return s || '';
        var trash = ['@', '#', '!', '^', '$'], codes = [], a, b, c, i, changed;
        for (a = 0; a < 5; a++) for (b = 0; b < 5; b++) {
            codes.push(btoa(trash[a] + trash[b]));
            for (c = 0; c < 5; c++) codes.push(btoa(trash[a] + trash[b] + trash[c]));
        }
        s = s.substr(2);
        do {
            changed = false;
            for (i = 0; i < codes.length; i++) {
                if (s.indexOf('//_//' + codes[i]) >= 0) {
                    s = s.split('//_//' + codes[i]).join('');
                    changed = true;
                }
            }
        } while (changed);
        s = s.split('//_//').join('');
        try { return decodeURIComponent(escape(atob(s))); } catch (e) { return ''; }
    }

    // "[360p]url or url,[720p]url or url" -> [{label, prem, urls[]}]
    function parseStreams(s) {
        var out = [], parts = s.split(/,(?=\[)/), i, close, label, urls, uniq, j;
        for (i = 0; i < parts.length; i++) {
            close = parts[i].indexOf(']');
            if (parts[i].charAt(0) !== '[' || close < 0) continue;
            label = parts[i].substring(1, close);
            urls = parts[i].substr(close + 1).split(' or ');
            uniq = [];
            for (j = 0; j < urls.length; j++) {
                if (/^https?:\/\//.test(urls[j]) && uniq.indexOf(urls[j]) < 0) uniq.push(urls[j]);
            }
            if (!uniq.length) continue;
            out.push({
                label: label.replace(/<[^>]*>/g, '').replace(/^\s+|\s+$/g, ''),
                prem: /prem/.test(label),
                urls: uniq
            });
        }
        return out;
    }

    function stream(d, tr, season, episode, cb) {
        var data = { id: d.id, translator_id: tr.id, favs: d.favs };
        if (d.isSeries) {
            data.season = season;
            data.episode = episode;
            data.action = 'get_stream';
        } else {
            data.is_camrip = tr.camrip;
            data.is_ads = tr.ads;
            data.is_director = tr.director;
            data.action = 'get_movie';
        }
        ajaxJson(data, function (err, j) {
            if (err) return cb(err);
            var q = parseStreams(decodeStreams(j.url)), i, same = true, prem = [], premSame = true;
            if (!q.length) return cb('Відео недоступне (можливо, обмеження за регіоном)');
            // Без преміуму сайт підставляє одну й ту саму коротку заглушку:
            // для преміум-озвучки — у всі якості, для звичайної — лише у преміум-якості.
            for (i = 1; i < q.length; i++) if (q[i].urls[0] !== q[0].urls[0]) same = false;
            for (i = 0; i < q.length; i++) if (q[i].prem) prem.push(q[i]);
            for (i = 1; i < prem.length; i++) if (prem[i].urls[0] !== prem[0].urls[0]) premSame = false;
            if (prem.length > 1 && premSame) for (i = 0; i < prem.length; i++) prem[i].locked = true;
            // thumbnails — адреса WebVTT з кадрами-мініатюрами для прев'ю під час перемотки.
            cb(null, { qualities: q, stub: q.length > 1 && same, thumbs: j.thumbnails || '' });
        });
    }

    function login(name, pass, cb) {
        Net.post('/ajax/login/', { login_name: name, login_password: pass, login_not_save: 0 }, function (err, text) {
            if (err) return cb(err);
            var j;
            try { j = JSON.parse(text); } catch (e) { return cb('Сайт повернув незрозумілу відповідь'); }
            if (j.success) return cb(null);
            if (j.logged_email) return cb('На сайті вже виконано вхід як ' + j.logged_email);
            cb(j.message ? txt(parseDoc(j.message).body) : 'Невірний логін або пароль');
        });
    }

    // Чи дійсна збережена сесія: на сторінці є id користувача, відмінний від 0.
    function checkAuth(cb) {
        Net.get('/', function (err, html) {
            if (err === Net.AUTH) return cb(null, false);
            if (err) return cb(err);
            var m = html.match(/id="member_user_id"[^>]*value="(\d+)"/);
            cb(null, !!(m && m[1] !== '0'));
        });
    }

    // Рейтинги IMDb і Кінопошуку беремо зі спливної підказки картки: у самому каталозі їх немає.
    // Порожній рядок — у тайтла такого рейтингу немає (часто в нових або українських).
    function ratings(id, cb) {
        Net.post('/engine/ajax/quick_content.php', { id: id, is_touch: 1 }, function (err, html) {
            if (err) return cb(err);
            var doc = parseDoc('<div>' + html + '</div>');
            function num(sel) {
                var v = txt(doc.querySelector(sel)).replace(',', '.');
                return /^\d+(\.\d+)?$/.test(v) && +v > 0 ? v : '';
            }
            cb(null, { imdb: num('.imdb b'), kp: num('.kp b') });
        });
    }

    // WebVTT мініатюр: кожен запис — проміжок часу і шматок спрайта "url#xywh=x,y,w,h".
    function thumbs(url, cb) {
        Net.get(url, function (err, text) {
            if (err) return cb(err);
            var out = [], blocks = String(text).replace(/\r/g, '').split(/\n\n+/), i, m;
            for (i = 0; i < blocks.length; i++) {
                m = blocks[i].match(/(\d+):(\d+):(\d+)(?:\.\d+)?\s*-->\s*(\d+):(\d+):(\d+)(?:\.\d+)?\s*\n\s*(\S+)#xywh=(\d+),(\d+),(\d+),(\d+)/);
                if (!m) continue;
                out.push({
                    start: +m[1] * 3600 + +m[2] * 60 + +m[3], end: +m[4] * 3600 + +m[5] * 60 + +m[6],
                    url: m[7], x: +m[8], y: +m[9], w: +m[10], h: +m[11]
                });
            }
            cb(null, out);
        });
    }

    return {
        list: list, search: search, details: details, episodes: episodes,
        stream: stream, thumbs: thumbs, ratings: ratings, login: login, checkAuth: checkAuth
    };
})();
