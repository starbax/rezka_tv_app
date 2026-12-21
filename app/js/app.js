/* Інтерфейс: шари екранів, навігація пультом, головна, каталог, сторінка фільму, плеєр, налаштування. */
(function () {
    'use strict';

    // Сенсорний пристрій (планшет): полиці гортаються пальцем, є кнопки «Назад».
    var NATIVE = window.RezkaIOS || window.RezkaAndroid || null;
    // На дотик браузер ще й імітує рух миші. Реакції на нього тут вимкнені: Safari скасовує клік,
    // якщо у відповідь на такий «рух» на сторінці щось з'явилось (прев'ю кадру, панель плеєра).
    var TOUCH = !!(NATIVE && NATIVE.isTouch && NATIVE.isTouch());
    if (TOUCH) document.documentElement.className += ' touch';

    function $(id) { return document.getElementById(id); }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }
    function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
    function visible(e) { return !!(e.offsetWidth || e.offsetHeight); }
    function fmt(t) {
        t = Math.max(0, Math.floor(t || 0));
        var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
        return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    function rem() { return parseFloat(document.documentElement.style.fontSize) || 20; }
    function plural(n, one, few, many) {
        var a = n % 10, b = n % 100;
        if (a === 1 && b !== 11) return one;
        if (a >= 2 && a <= 4 && (b < 10 || b >= 20)) return few;
        return many;
    }
    function pad2(v) { return /^\d$/.test(v) ? '0' + v : String(v); }
    // Кількість голосів коротко: 155227 → «155 тис.».
    function votes(v) {
        var n = parseInt(v, 10);
        if (!n) return '';
        if (n >= 1e6) return String(Math.round(n / 1e5) / 10).replace('.', ',') + ' млн';
        if (n >= 1e3) return Math.round(n / 1e3) + ' тис.';
        return String(n);
    }
    function dots(s) { return String(s || '').replace(/\s*,\s*/g, ' · '); }
    // Розмір великої назви за довжиною: щоб вона вміщалась у два рядки й не штовхала кнопки на полиці нижче.
    function titleSize(t) { return t.length > 30 ? ' xlong' : t.length > 14 ? ' long' : ''; }
    function fit() { document.documentElement.style.fontSize = (window.innerWidth / 96) + 'px'; }
    fit();
    window.addEventListener('resize', fit);

    var ICONS = {
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
        gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
        play: '<svg viewBox="0 0 20 22"><path d="M2 1.5v19l17-9.5z" fill="currentColor"/></svg>',
        pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14.5" y="4" width="4.5" height="16" rx="1.2"/></svg>',
        prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 19.5L8.5 12 19 4.5z"/><rect x="4.5" y="4.5" width="2.6" height="15" rx="1"/></svg>',
        next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 19.5L15.5 12 5 4.5z"/><rect x="16.9" y="4.5" width="2.6" height="15" rx="1"/></svg>',
        chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
        down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'
    };
    function icon(name, cls) {
        var s = el('span', 'ico' + (cls ? ' ' + cls : ''));
        s.innerHTML = ICONS[name];
        return s;
    }

    // Тип тайтла сайт пише російською — у підписах показуємо українською.
    var TYPES = { 'Фильм': 'Фільм', 'Сериал': 'Серіал', 'Мультфильм': 'Мультфільм', 'Аниме': 'Аніме' };
    function typeName(t) { return TYPES[t] || t || ''; }

    // Кільце завантаження, як у плеєрі: size — 'md' (списки, сторінка тайтлу) або 'sm' (плашка, рядок тексту).
    function ring(size) { return el('div', 'spin ' + size); }

    var toastTimer = null, toastBusyOn = false;
    function toast(msg) {
        var t = $('toast');
        toastBusyOn = false;
        t.classList.remove('busy');
        t.textContent = msg;
        t.classList.remove('hidden');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 5000);
    }
    // Плашка «зачекайте»: кільце й, за потреби, короткий підпис. Ховає її toastIdle(), коли справу зроблено;
    // якщо відповіді так і не буде — зникне сама за 30 с.
    function toastBusy(msg) {
        var t = $('toast');
        clearTimeout(toastTimer);
        clear(t);
        t.appendChild(ring('sm'));
        if (msg) t.appendChild(el('span', '', msg));
        t.classList.add('busy');
        t.classList.remove('hidden');
        toastBusyOn = true;
        toastTimer = setTimeout(toastIdle, 30000);
    }
    function toastIdle() {
        if (!toastBusyOn) return;
        toastBusyOn = false;
        clearTimeout(toastTimer);
        $('toast').classList.add('hidden');
    }

    /* ================= шари та фокус ================= */
    var layers = [{ el: $('main'), last: null }];
    function top() { return layers[layers.length - 1]; }
    function openLayer(node, onClose) {
        layers.push({ el: node, last: null, onClose: onClose });
        node.classList.remove('hidden');
    }
    function closeLayer() {
        if (layers.length < 2) return;
        var l = layers.pop();
        l.el.classList.add('hidden');
        if (l.onClose) l.onClose();
        Focus.restore();
    }

    function ensureVisible(e) {
        var p = e.parentNode, r, c, pad, i, all, last, hidden;
        // Спершу горизонтальна полиця (якщо картка в ній), потім вертикальна прокрутка сторінки.
        while (p && p !== document.body) {
            if (p.classList && p.classList.contains('row-h')) {
                r = e.getBoundingClientRect();
                c = p.getBoundingClientRect();
                pad = rem() * 4.8;
                if (r.right > c.right - pad) p.scrollLeft += r.right - (c.right - pad);
                else if (r.left < c.left + pad) p.scrollLeft -= (c.left + pad) - r.left;
            }
            if (p.classList && p.classList.contains('scroll')) break;
            p = p.parentNode;
        }
        if (!p || p === document.body) return;
        r = e.getBoundingClientRect();
        c = p.getBoundingClientRect();
        pad = c.height * 0.12;
        // Полиця прокручується цілком, разом із заголовком: її верх стає під верхню панель.
        var shelf = e.parentNode;
        while (shelf && shelf !== p && !(shelf.classList && shelf.classList.contains('shelf'))) shelf = shelf.parentNode;
        if (shelf && shelf !== p) {
            r = shelf.getBoundingClientRect();
            if (r.top < c.top || r.bottom > c.bottom) p.scrollTop += r.top - c.top - rem() * 0.6;
            return;
        }
        // Кнопки вітрини — сторінка з самого верху, щоб вітрину було видно цілком.
        for (shelf = e.parentNode; shelf && shelf !== p; shelf = shelf.parentNode) {
            if (shelf.classList && shelf.classList.contains('hero')) { p.scrollTop = 0; return; }
        }
        // Перший елемент прокрутки — показуємо її з самого верху, інакше заголовок лишається обрізаним.
        all = p.querySelectorAll('.focusable');
        for (i = 0; i < all.length; i++) if (visible(all[i])) break;
        if (all[i] === e) { p.scrollTop = 0; return; }
        if (r.top < c.top + pad) p.scrollTop -= (c.top + pad - r.top);
        else if (r.bottom > c.bottom - pad) {
            // Запас знизу потрібен, щоб побачити наступний ряд. Якщо нижче нічого немає,
            // не прокручуємо в порожній відступ: це обрізало верх сторінки фільму.
            last = p.lastElementChild;
            while (last && !visible(last)) last = last.previousElementSibling;
            hidden = last ? last.getBoundingClientRect().bottom - c.bottom : 0;
            p.scrollTop += Math.min(r.bottom - (c.bottom - pad), Math.max(0, hidden));
        }
    }

    // Межі елемента без анімації збільшення: масштаб іде від центру, тож центр той самий, а розмір — з розкладки.
    // Інакше під час анімації (або коли кнопку тримають) сусід здається «позаду» і навігація його перескакує.
    function box(e) {
        var r = e.getBoundingClientRect(), w = e.offsetWidth, h = e.offsetHeight, cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: w, height: h };
    }
    function activeMenuItem() { return $('topbar').querySelector('.menu-item.active'); }
    // Куди йде «Вниз» з верхньої панелі: на поле пошуку чи вітрину, якщо вони є, інакше — на першу картку,
    // а не на кнопки в заголовку (фільтри, «Очистити історію»): до них веде «Вгору» з першого ряду.
    function contentEntry() {
        var sc = $('scroller'), c = sc.getBoundingClientRect();
        function first(root) {
            var all = root.querySelectorAll('.focusable'), i, r;
            for (i = 0; i < all.length; i++) {
                if (!visible(all[i])) continue;
                r = all[i].getBoundingClientRect();
                if (r.bottom > c.top + 4 && r.top < c.bottom && r.left >= 0 && r.right <= window.innerWidth) return all[i];
            }
            return null;
        }
        if ($('head').querySelector('input, .hero')) return first(sc);
        return first($('grid')) || first(sc);
    }

    var Focus = {
        cur: null,
        grp: null,
        set: function (e, noScroll) {
            if (!e) return;
            if (Focus.cur) Focus.cur.classList.remove('focus');
            Focus.cur = e;
            e.classList.add('focus');
            // Група (верхня панель, перемикач) знає, що фокус у ній: поточний пункт тоді лише підсвічений.
            var g = e.parentNode;
            while (g && g !== document.body && !(g.classList && g.classList.contains('grp'))) g = g.parentNode;
            if (g === document.body) g = null;
            if (Focus.grp !== g) {
                if (Focus.grp) Focus.grp.classList.remove('has-focus');
                if (g) g.classList.add('has-focus');
                Focus.grp = g;
            }
            top().last = e;
            if (!noScroll) ensureVisible(e);
            if (e.onFocus) e.onFocus();
        },
        first: function () {
            var l = top().el.querySelectorAll('.focusable'), i;
            for (i = 0; i < l.length; i++) if (visible(l[i])) return l[i];
            return null;
        },
        restore: function () {
            var t = top(), e = t.last;
            if (!e || !t.el.contains(e) || !visible(e)) e = t.el === $('main') ? activeMenuItem() : Focus.first();
            if (e) Focus.set(e);
        },
        // Просторова навігація: найближчий елемент у напрямку, перевага тим, що на одній лінії.
        move: function (dir) {
            var scope = top().el, cur = Focus.cur, entry;
            if (!cur || !scope.contains(cur) || !visible(cur)) { Focus.set(Focus.first()); return; }
            // «Вниз» з верхньої панелі — на перший елемент, який зараз видно на сторінці.
            if (dir === 'down' && scope === $('main') && $('topbar').contains(cur)) {
                entry = contentEntry();
                if (entry) { Focus.set(entry); return; }
            }
            var a = box(cur), list = scope.querySelectorAll('.focusable'), sc = $('scroller');
            var best = null, bestScore = 1e12, bestIn = null, inScore = 1e12, i, c, b, main, cross, score, horiz = dir === 'left' || dir === 'right';
            // «Вгору» спершу йде елементами сторінки (вітрина, фільтри, поле пошуку), а на верхню панель — коли вище нічого.
            var stepIn = dir === 'up' && scope === $('main') && sc.contains(cur);
            for (i = 0; i < list.length; i++) {
                c = list[i];
                if (c === cur || !visible(c)) continue;
                b = box(c);
                if (dir === 'right') main = b.left - a.right;
                else if (dir === 'left') main = a.left - b.right;
                else if (dir === 'down') main = b.top - a.bottom;
                else main = a.top - b.bottom;
                if (main < -4) continue;
                if (horiz) cross = Math.max(0, b.top - a.bottom, a.top - b.bottom);
                else cross = Math.max(0, b.left - a.right, a.left - b.right);
                score = Math.max(0, main) + cross * 2 + (cross > 0 ? 3000 : 0);
                if (score < bestScore) { bestScore = score; best = c; }
                if (stepIn && score < inScore && sc.contains(c)) { inScore = score; bestIn = c; }
            }
            if (bestIn) best = bestIn;
            // З вмісту на верхню панель повертаємось на поточний розділ, а не на випадковий пункт.
            if (best && best.classList.contains('menu-item') && !cur.classList.contains('menu-item')) {
                best = activeMenuItem() || best;
            }
            if (best) Focus.set(best);
        }
    };

    function activate(e) {
        if (!e) return;
        if (e.tagName === 'INPUT') e.focus();
        else if (e.onActivate) e.onActivate();
    }
    function focusableFrom(node) {
        var scope = top().el;
        while (node && node !== document.body) {
            if (node.classList && node.classList.contains('focusable')) return scope.contains(node) ? node : null;
            node = node.parentNode;
        }
        return null;
    }
    // Фокус іде за вказівником лише коли той справді рухається: нерухомий курсор
    // не повинен перехоплювати фокус, коли під ним з'являється новий екран.
    var mouseX = -1, mouseY = -1;
    document.addEventListener('mousemove', function (ev) {
        if (TOUCH) return;
        if (ev.clientX === mouseX && ev.clientY === mouseY) return;
        mouseX = ev.clientX;
        mouseY = ev.clientY;
        var f = focusableFrom(ev.target);
        if (f && f !== Focus.cur) Focus.set(f, true);
    });
    document.addEventListener('click', function (ev) {
        var f = focusableFrom(ev.target);
        if (f) { Focus.set(f, true); if (f.tagName !== 'INPUT') activate(f); }
    });

    /* ================= розмитий фон ================= */
    // Два шари по черзі: новий постер проявляється поверх старого, коли вже завантажився.
    function Backdrop(root) {
        this.imgs = root.querySelectorAll('.bd-img');
        this.cur = 0;
        this.url = null;
        this.want = null;
        this.timer = null;
    }
    Backdrop.prototype.set = function (url, delay) {
        var self = this;
        url = url || null;
        clearTimeout(this.timer);
        this.want = url;
        if (url === this.url) return;
        this.timer = setTimeout(function () {
            if (!url) { self.show(null, null); return; }
            var im = new Image();
            im.onload = function () { if (self.want === url) self.show(url, im); };
            im.onerror = function () { if (self.want === url) self.show(url, null); };
            im.src = url;
        }, delay || 0);
    };
    Backdrop.prototype.show = function (url, im) {
        var next = this.imgs[1 - this.cur], ok = !!(im && im.naturalWidth);
        this.url = url;
        if (ok) Backdrop.paint(next, im);
        next.classList.toggle('on', ok);
        this.imgs[this.cur].classList.remove('on');
        this.cur = 1 - this.cur;
    };
    // Постер «під обріз» (як background-size: cover, по вертикалі ближче до верху) — спершу в полотно 16×10,
    // потім розтягуємо в 64×40: м'яке розмиття без фільтрів. Притемнення — як brightness(0.5).
    var bdTiny = document.createElement('canvas');
    bdTiny.width = 16;
    bdTiny.height = 10;
    Backdrop.paint = function (canvas, im) {
        var t = bdTiny.getContext('2d'), c = canvas.getContext('2d'), iw = im.naturalWidth, ih = im.naturalHeight,
            k = Math.max(bdTiny.width / iw, bdTiny.height / ih), sw = bdTiny.width / k, sh = bdTiny.height / k;
        t.clearRect(0, 0, bdTiny.width, bdTiny.height);
        t.drawImage(im, (iw - sw) / 2, (ih - sh) * 0.3, sw, sh, 0, 0, bdTiny.width, bdTiny.height);
        c.clearRect(0, 0, canvas.width, canvas.height);
        c.drawImage(bdTiny, 0, 0, canvas.width, canvas.height);
        c.fillStyle = 'rgba(0,0,0,0.5)';
        c.fillRect(0, 0, canvas.width, canvas.height);
    };
    var Bd = new Backdrop($('bd')), DBd = new Backdrop($('d-bd'));
    function setMode(mode) { $('main').className = 'layer m-' + mode; }

    /* ================= бічна панель вибору ================= */
    // options: { label, note, active, focus, ua, prem, danger, add } — решта полів передається в onSelect.
    function openMenu(title, options, onSelect, sub) {
        var box = $('modal-list'), first = null;
        clear(box);
        $('modal-title').textContent = title;
        $('modal-sub').textContent = sub || '';
        $('modal-sub').classList.toggle('hidden', !sub);
        // Пункти, які можна прибрати зі списку, мають праворуч кнопку ✕ (на пульті — стрілка вправо).
        var withDel = options.some(function (o) { return o.del; });
        options.forEach(function (o) {
            var n = el('div', 'option focusable' + (o.active ? ' active' : '') + (o.danger ? ' danger' : '') + (o.add ? ' add' : ''));
            if (o.add) n.appendChild(el('span', 'o-plus', '+'));
            n.appendChild(el('span', 'o-label', o.label));
            if (o.ua) n.appendChild(el('span', 'tag-ua', 'UA'));
            if (o.prem) n.appendChild(el('span', 'tag-prem', 'Premium'));
            if (o.note) n.appendChild(el('span', 'o-note', o.note));
            else if (o.active) n.appendChild(el('span', 'o-note', '✓'));
            n.onActivate = function () { closeLayer(); onSelect(o); };
            if ((o.active || o.focus) && !first) first = n;
            if (!withDel || o.add) { box.appendChild(n); return; }
            var row = el('div', 'mrow');
            row.appendChild(n);
            if (o.del) {
                var d = el('div', 'o-del focusable');
                d.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6 L18 18 M18 6 L6 18"/></svg>';
                d.onActivate = function () {
                    // Фокус — на ✕ сусіднього рядка (спершу нижче), а як таких немає — на рядок вище.
                    function near(r, dir) { for (; r; r = r[dir]) { var x = r.querySelector && r.querySelector('.o-del'); if (x) return x; } return null; }
                    var f = near(row.nextSibling, 'nextSibling') || near(row.previousSibling, 'previousSibling'),
                        prev = row.previousSibling;
                    o.del(o);
                    box.removeChild(row);
                    // Прибрали останню ✕ — рядки знову на всю ширину.
                    if (!box.querySelector('.o-del')) Array.prototype.forEach.call(box.querySelectorAll('.o-gap'), function (g) { g.parentNode.removeChild(g); });
                    Focus.set(f || (prev && (prev.querySelector('.focusable') || prev)) || Focus.first());
                };
                row.appendChild(d);
            } else row.appendChild(el('div', 'o-gap'));
            box.appendChild(row);
        });
        box.scrollTop = 0;
        openLayer($('modal'));
        Focus.set(first || Focus.first());
    }

    /* ================= діалоги: адреса вручну і вхід ================= */
    function openDialog(title, text, build, onClose) {
        var box = $('dialog-box');
        clear(box);
        box.appendChild(el('div', 'dlg-title', title));
        if (text) box.appendChild(el('p', '', text));
        build(box);
        openLayer($('dialog'), onClose);
        Focus.set(Focus.first());
    }
    function button(parent, cls, label, fn) {
        var b = el('div', 'btn focusable' + (cls ? ' ' + cls : ''), label);
        b.onActivate = fn;
        parent.appendChild(b);
        return b;
    }

    // Після зміни дзеркала чи входу перезавантажуємо поточний розділ.
    function reloadCurrent() {
        selectMenu(currentMenu, true);
        if (top().el === $('main')) Focus.set(activeMenuItem());
    }

    var Mirror = { OFFICIAL: 'rezka.ag' };
    Mirror.set = function (value) {
        var v = String(value).replace(/^\s*https?:\/\//i, '').replace(/[\/\s].*$/, '').toLowerCase();
        if (!v || v.indexOf('.') < 0) return false;
        // Дзеркала працюють з однією базою акаунтів, тож cookies входу переносимо на нове дзеркало.
        // Копію старих cookies тримаємо, щоб відновити їх, якщо нове дзеркало сесію не прийме.
        if (v !== Net.domain()) Mirror.prevCookies = Store.get('cookies', {});
        Store.set('domain', v);
        var recent = Store.get('mirrors', [Mirror.OFFICIAL]).filter(function (m) { return m !== v; });
        recent.unshift(v);
        Store.set('mirrors', recent.slice(0, 6));
        renderUser();
        return true;
    };
    // Після зміни дзеркала перевіряємо, чи діє на ньому збережена сесія.
    Mirror.checkSession = function (after) {
        var dom = Net.domain();
        Rezka.checkAuth(function (err, ok) {
            if (dom !== Net.domain()) return;
            if (err || ok) {
                if (ok) toast('Дзеркало: ' + dom + ' · вхід збережено');
            } else {
                // Сайт міг стерти cookies у відповіді — повертаємо ті, що були до зміни дзеркала.
                if (Mirror.prevCookies) Store.set('cookies', Mirror.prevCookies);
                Store.set('user', null);
                renderUser();
                toast('На дзеркалі ' + dom + ' сесія не діє — увійдіть знову');
            }
            Mirror.prevCookies = null;
            if (after) after();
        });
    };
    Mirror.done = function (old, after) {
        toast('Дзеркало: ' + Net.domain());
        if (old !== Net.domain() && Store.get('user', null)) Mirror.checkSession(after);
        else if (after) after();
    };
    // Вибір дзеркала: недавні адреси та офіційна, або нова вручну.
    Mirror.prompt = function (after) {
        var cur = Net.domain(), list = Store.get('mirrors', [Mirror.OFFICIAL]).slice(), opts = [];
        if (list.indexOf(cur) < 0) list.unshift(cur);
        if (list.indexOf(Mirror.OFFICIAL) < 0) list.push(Mirror.OFFICIAL);
        list.forEach(function (m) {
            opts.push({ label: m, m: m, active: m === cur, note: m === cur ? 'поточне' : m === Mirror.OFFICIAL ? 'офіційне' : '',
                del: m !== cur && m !== Mirror.OFFICIAL ? Mirror.remove : null });
        });
        opts.push({ label: 'Ввести адресу вручну', add: true });
        openMenu('Дзеркало', opts, function (o) {
            var old = Net.domain();
            if (o.add) { Mirror.input(after); return; }
            Mirror.set(o.m);
            Mirror.done(old, after);
        }, 'Вхід зберігається: після зміни застосунок сам перевірить сесію на новій адресі. Зайву адресу можна прибрати кнопкою ✕.');
    };
    Mirror.remove = function (o) {
        Store.set('mirrors', Store.get('mirrors', [Mirror.OFFICIAL]).filter(function (m) { return m !== o.m; }));
        toast('Дзеркало ' + o.m + ' прибрано зі списку');
    };
    Mirror.input = function (after) {
        openDialog('Адреса сайту (дзеркало)',
            'Введіть домен, з якого застосунок братиме каталог, наприклад rezka.ag. Якщо дзеркало вимагає входу, застосунок одразу запропонує увійти.',
            function (box) {
                var input = el('input', 'field focusable'), row;
                function apply(v) {
                    var old = Net.domain();
                    if (!Mirror.set(v)) { toast('Вкажіть домен, наприклад rezka.ag'); return; }
                    closeLayer();
                    Mirror.done(old, after);
                }
                input.type = 'text';
                input.value = Net.domain();
                input.onSubmit = function () { apply(input.value); };
                box.appendChild(input);
                row = el('div', 'row');
                button(row, 'primary', 'Зберегти', input.onSubmit);
                button(row, '', 'Скасувати', closeLayer);
                box.appendChild(row);
            });
    };

    var Auth = { shown: false };
    Auth.prompt = function (after) {
        if (Auth.shown) return;
        Auth.shown = true;
        openDialog('Вхід в акаунт',
            'Сайт ' + Net.domain() + ': введіть email і пароль свого акаунта. Пароль не зберігається — лише сесія.',
            function (box) {
                var name = el('input', 'field focusable'), pass = el('input', 'field focusable'), row, busy = false;
                function submit() {
                    if (busy) return;
                    if (!name.value || !pass.value) { toast('Введіть email і пароль'); return; }
                    busy = true;
                    toastBusy('Вхід');
                    Rezka.login(name.value.replace(/^\s+|\s+$/g, ''), pass.value, function (err) {
                        busy = false;
                        if (err) { toast(err === Net.AUTH ? 'Сайт не прийняв вхід' : String(err)); return; }
                        Store.set('user', name.value.replace(/^\s+|\s+$/g, ''));
                        renderUser();
                        closeLayer();
                        toast('Вхід виконано');
                        if (after) after();
                    });
                }
                name.type = 'email';
                name.placeholder = 'Email або логін';
                name.value = Store.get('lastLogin', '');
                name.onSubmit = function () { Store.set('lastLogin', name.value); Focus.set(pass); pass.focus(); };
                pass.type = 'password';
                pass.placeholder = 'Пароль';
                pass.onSubmit = function () { Store.set('lastLogin', name.value); submit(); };
                box.appendChild(name);
                box.appendChild(pass);
                row = el('div', 'row');
                button(row, 'primary', 'Увійти', pass.onSubmit);
                button(row, '', 'Змінити дзеркало', function () { closeLayer(); Mirror.prompt(after || reloadCurrent); });
                button(row, '', 'Скасувати', closeLayer);
                box.appendChild(row);
            },
            function () { Auth.shown = false; });
    };
    // Сайт відповів формою входу: стара сесія (якщо була) недійсна.
    Auth.required = function (after) {
        if (Store.get('user', null)) { Store.set('user', null); renderUser(); }
        Auth.prompt(after);
    };

    /* ================= історія перегляду ================= */
    var History = {
        all: function () { return Store.get('history', []); },
        find: function (id) {
            var h = History.all(), i;
            for (i = 0; i < h.length; i++) if (h[i].id === id) return h[i];
            return null;
        },
        save: function (rec) {
            var h = History.all().filter(function (x) { return x.id !== rec.id; });
            rec.ts = Date.now();
            h.unshift(rec);
            Store.set('history', h.slice(0, 60));
        }
    };

    // Переглянуті серії: позначка ✓ на плитці. Серія вважається переглянутою після 90% тривалості.
    // Ключ з літерою: інакше числові id ішли б у порядку чисел, а не додавання.
    var Seen = {
        list: function (id) { return Store.get('seen', {})['i' + id] || []; },
        mark: function (id, season, episode) {
            var all = Store.get('seen', {}), key = 'i' + id, k = season + ':' + episode, l = all[key] || [], keys;
            if (l.indexOf(k) >= 0) return;
            l.push(k);
            delete all[key];
            all[key] = l;
            keys = Object.keys(all);
            if (keys.length > 300) keys.slice(0, keys.length - 300).forEach(function (x) { delete all[x]; });
            Store.set('seen', all);
        }
    };

    /* ================= головний екран: спільне ================= */
    var MENU = [
        { key: 'search', label: 'Пошук', icon: 'search' },
        { key: 'home', label: 'Головна' },
        { key: 'cat', label: 'Фільми', path: '/films/' },
        { key: 'cat', label: 'Серіали', path: '/series/' },
        { key: 'cat', label: 'Мультфільми', path: '/cartoons/' },
        { key: 'cat', label: 'Аніме', path: '/animation/' },
        { key: 'history', label: 'Продовжити' },
        { key: 'settings', label: 'Налаштування', icon: 'gear', right: true }
    ];
    var FILTERS = [
        { id: 'last', label: 'Останні' },
        { id: 'popular', label: 'Популярні' },
        { id: 'watching', label: 'Зараз дивляться' }
    ];
    var grid = $('grid'), head = $('head'), scroller = $('scroller'), statusEl = $('status');
    var list = { token: 0, page: 0, more: false, loading: false, fetch: null };
    var currentMenu = null, currentFilter = 'last';
    var searchTimer = null, SEARCH_HINT = 'Пошук починається сам від 3 символів';

    function setStatus(t) {
        statusEl.className = '';
        statusEl.style.height = '';
        statusEl.textContent = t || '';
    }
    // Кільце замість «Завантаження…»: якщо під ним порожній екран — посередині вільного місця,
    // а під час догрузки — по центру під останнім рядом.
    function setLoading() {
        var free;
        setStatus('');
        if (Home.el && Home.el.classList.contains('empty') && document.body.contains(Home.el)) return; // кільце вже у вітрині
        statusEl.className = 'busy';
        statusEl.appendChild(ring('md'));
        free = scroller.getBoundingClientRect().bottom - statusEl.getBoundingClientRect().top - rem() * 3;
        if (free > rem() * 8) statusEl.style.height = free + 'px';
    }

    // Помилка завантаження каталогу: пояснення і кнопки, щоб не шукати їх у налаштуваннях.
    function showListError(err) {
        var auth = err === Net.AUTH, row = el('div', 'row');
        setStatus('');
        statusEl.appendChild(el('p', '', auth ? 'Сайт ' + Net.domain() + ' вимагає входу в акаунт.' : String(err)));
        if (auth) button(row, 'primary', 'Увійти', function () { Auth.prompt(reloadCurrent); });
        else button(row, 'primary', 'Повторити', reloadCurrent);
        button(row, '', 'Змінити дзеркало', function () { Mirror.prompt(reloadCurrent); });
        statusEl.appendChild(row);
        if (auth) Auth.required(reloadCurrent);
    }

    /* ================= рейтинг IMDb на картках ================= */
    // Сайт не показує рейтинг у каталозі й пошуку, тож для кожної картки робимо окремий
    // невеликий запит: спершу для карток на екрані, далі по черзі. Результат кешуємо на тиждень,
    // тож повторний перегляд розділу не робить запитів зовсім.
    // Темп обмежений: на ~15 запитів за 2 с сайт відповідає 503 (перевірено на ТВ), а з паузою
    // 300 мс між запитами пропускає всі. Тримаємо 350 мс із запасом.
    var Ratings = { mem: Store.get('ratings', {}), queue: [], active: 0, saveTimer: null, timer: null, last: 0, until: 0, backoff: 0 };
    Ratings.PARALLEL = 2;
    Ratings.GAP = 350;            // мс між початками запитів
    Ratings.TTL = 7 * 864e5;      // є рейтинг — оновлюємо раз на тиждень
    Ratings.TTL_NONE = 864e5;     // рейтингу ще немає (новинка) — перевіряємо знову через добу
    Ratings.LIMIT = 3000;         // скільки тайтлів тримати в кеші

    Ratings.cached = function (id) {
        var c = Ratings.mem[id];
        if (!c || Date.now() - c[1] > (c[0] ? Ratings.TTL : Ratings.TTL_NONE)) return null;
        return c;
    };
    Ratings.render = function (poster, imdb) {
        if (!imdb || poster.querySelector('.imdb')) return;
        var b = el('div', 'imdb');
        b.appendChild(el('b', '', 'IMDb'));
        b.appendChild(document.createTextNode(imdb));
        poster.appendChild(b);
    };
    Ratings.attach = function (id, poster) {
        if (!id) return;
        var c = Ratings.cached(id);
        if (c) { Ratings.render(poster, c[0]); return; }
        Ratings.queue.push({ id: id, poster: poster, tries: 0 });
        // Картку ще не додано на сторінку — запускаємо чергу, коли весь ряд карток уже на місці.
        Ratings.later(0);
    };
    Ratings.later = function (ms) {
        if (Ratings.timer) return;
        Ratings.timer = setTimeout(function () { Ratings.timer = null; Ratings.pump(); }, ms);
    };
    Ratings.pump = function () {
        var job, c, wait;
        while (Ratings.active < Ratings.PARALLEL && Ratings.queue.length) {
            wait = Math.max(Ratings.last + Ratings.GAP, Ratings.until) - Date.now();
            if (wait > 0) { Ratings.later(wait); return; }
            job = Ratings.take();
            if (!job) return;
            c = Ratings.cached(job.id);
            if (c) { Ratings.render(job.poster, c[0]); continue; }
            Ratings.load(job);
        }
    };
    // Наступна картка: спершу ті, що зараз на екрані, інакше — перша в черзі.
    // Картки вже закритого розділу викидаємо без запиту.
    Ratings.take = function () {
        var q = Ratings.queue, first = -1, i, r, H = window.innerHeight, W = window.innerWidth;
        for (i = 0; i < q.length; i++) {
            if (!document.body.contains(q[i].poster)) { q.splice(i--, 1); continue; }
            if (first < 0) first = i;
            r = q[i].poster.getBoundingClientRect();
            if (r.width && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W) return q.splice(i, 1)[0];
        }
        return first < 0 ? null : q.splice(first, 1)[0];
    };
    Ratings.load = function (job) {
        Ratings.active++;
        Ratings.last = Date.now();
        Rezka.ratings(job.id, function (err, r) {
            Ratings.active--;
            if (err) {
                // Сайт попросив пригальмувати (503) або тимчасово недоступний: картку повертаємо в чергу,
                // а паузу щоразу подвоюємо (3 с, 6 с … до хвилини). Після трьох невдач картку облишаємо
                // до наступного показу розділу.
                Ratings.backoff = Math.min((Ratings.backoff || 1500) * 2, 60000);
                Ratings.until = Date.now() + Ratings.backoff;
                if (++job.tries < 3) Ratings.queue.unshift(job);
                Ratings.pump();
                return;
            }
            Ratings.backoff = 0;
            Ratings.mem[job.id] = [r.imdb, Date.now()];
            Ratings.render(job.poster, r.imdb);
            Ratings.save();
            Ratings.pump();
        });
    };
    // Запис у сховище — не частіше ніж раз на кілька секунд, а не після кожної картки.
    Ratings.save = function () {
        if (Ratings.saveTimer) return;
        Ratings.saveTimer = setTimeout(function () {
            var ids = Object.keys(Ratings.mem), m = Ratings.mem;
            Ratings.saveTimer = null;
            if (ids.length > Ratings.LIMIT) {
                ids.sort(function (a, b) { return m[a][1] - m[b][1]; });
                ids.slice(0, ids.length - Ratings.LIMIT * 0.8).forEach(function (id) { delete m[id]; });
            }
            Store.set('ratings', m);
        }, 3000);
    };

    // Рядок рейтингів і фактів під назвою. full — для сторінки фільму (повна дата, якість, тривалість).
    // «97 мин.» з сайту → хвилини; 0, якщо запис незрозумілий.
    function runtimeMin(s) { var m = /(\d+)\s*мин/.exec(s || ''); return m ? +m[1] : 0; }
    function runtimeText(min) {
        var h = Math.floor(min / 60), m = min % 60;
        return (h ? h + ' год' : '') + (h && m ? ' ' : '') + (m ? m + ' хв' : '');
    }
    // Коли фільм закінчиться, якщо ввімкнути зараз (з урахуванням місця, де зупинились).
    function endsAt(min, item) {
        var h = item && History.find(item.id), left = min * 60, d;
        if (h && !h.season && h.t > 30) left = Math.max(0, (h.dur || left) - h.t);
        d = new Date(Date.now() + left * 1000);
        return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2);
    }

    function fillMeta(box, d, item, full) {
        var r = d && d.rates, imdb = r && r.imdb ? r.imdb.v : '', facts = [], c, g, min;
        if (!imdb && item) { c = Ratings.cached(item.id); if (c && c[0]) imdb = c[0]; }
        if (imdb) {
            box.appendChild(el('span', 'r-imdb', 'IMDb ' + imdb));
            if (r && r.imdb && r.imdb.votes) box.appendChild(el('span', 'r-votes', votes(r.imdb.votes)));
        }
        // Тривалість фільму — окремо й одразу після рейтингів: у кінці рядка її обрізало разом із жанрами.
        min = full && d && !d.isSeries ? runtimeMin(d.duration) : 0;
        if (min) {
            box.appendChild(el('span', 'r-dur', runtimeText(min)));
            box.appendChild(el('span', 'r-votes', 'закінчиться о ' + endsAt(min, item)));
        }
        if (d) {
            g = d.genre ? d.genre.split(/\s*,\s*/).filter(function (x) { return !/^Зарубежн/.test(x); }) : [];
            if (full ? d.date : (d.date.match(/\d{4}/) || [''])[0]) facts.push(full ? d.date : d.date.match(/\d{4}/)[0]);
            if (d.country) facts.push(d.country.split(/\s*,\s*/).slice(0, 2).join(', '));
            if (g.length) facts.push(g.slice(0, full ? 3 : 2).join(', '));
            if (full) {
                if (d.quality) facts.push(d.quality);
                if (!min && !d.isSeries && d.duration) facts.push(d.duration);
            } else {
                if (d.age) facts.push(d.age);
                if (d.isSeries && d.seasons && d.seasons.length) facts.push(d.seasons.length + ' ' + plural(d.seasons.length, 'сезон', 'сезони', 'сезонів'));
            }
        } else if (item && item.misc) facts.push(dots(item.misc));
        if (facts.length) box.appendChild(el('span', 'facts', facts.join(' · ')));
    }

    function makeCard(item, opts) {
        opts = opts || {};
        var c = el('div', 'card focusable'), p = el('div', 'poster'), img, pr;
        if (item.poster) {
            img = el('img');
            img.src = item.poster;
            img.onerror = function () { img.style.display = 'none'; };
            p.appendChild(img);
        }
        if (opts.mixed && item.type) p.appendChild(el('div', 'type', typeName(item.type)));
        if (item.info) p.appendChild(el('div', 'badge', item.info));
        Ratings.attach(item.id, p);
        if (item.dur && item.t) {
            pr = el('div', 'progress');
            pr.style.width = Math.min(100, Math.round(item.t / item.dur * 100)) + '%';
            p.appendChild(pr);
        }
        c.appendChild(p);
        c.appendChild(el('div', 'title', item.title));
        c.appendChild(el('div', 'misc', dots(item.misc)));
        c.onActivate = function () { Detail.open(item); };
        c.onFocus = function () { if (opts.onFocus) opts.onFocus(c, item); };
        return c;
    }

    // Фокус на картці сітки: догружаємо наступну сторінку заздалегідь. Фон за фокусом не міняємо:
    // плавна зміна фону на весь екран на кожному кроці пульта телевізору не під силу.
    function gridFocus(c) {
        var kids = grid.children, idx = Array.prototype.indexOf.call(kids, c);
        if (idx >= kids.length - 14) loadMore();
    }

    function startList(fetchFn, focusFirst, mixed) {
        list.token++;
        list.page = 0;
        list.more = true;
        list.loading = false;
        list.fetch = fetchFn;
        list.focusFirst = !!focusFirst;
        list.mixed = !!mixed;
        clear(grid);
        scroller.scrollTop = 0;
        loadMore();
    }

    function loadMore() {
        if (list.loading || !list.more || !list.fetch) return;
        var tk = list.token;
        list.loading = true;
        setLoading();
        list.fetch(list.page + 1, function (err, res) {
            if (tk !== list.token) return;
            list.loading = false;
            if (err) { list.more = false; showListError(err); return; }
            list.page++;
            list.more = res.more && res.items.length > 0;
            res.items.forEach(function (it) { grid.appendChild(makeCard(it, { mixed: list.mixed, onFocus: gridFocus })); });
            // Поки фокус ще на панелі, фоном — постер першого тайтла сторінки.
            if (list.page === 1 && res.items.length && !grid.contains(Focus.cur)) Bd.set(res.items[0].poster);
            setStatus(grid.children.length ? '' : (list.emptyText || 'Нічого не знайдено'));
            if (list.focusFirst && grid.firstChild) { list.focusFirst = false; Focus.set(grid.firstChild); }
        });
    }
    scroller.addEventListener('scroll', function () {
        if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - scroller.clientHeight) loadMore();
    });

    function renderFilters() {
        var seg = el('div', 'seg grp');
        FILTERS.forEach(function (f) {
            var chip = el('div', 'chip focusable' + (f.id === currentFilter ? ' active' : ''), f.label);
            chip.onActivate = function () {
                currentFilter = f.id;
                selectMenu(currentMenu, true);
                var chips = head.querySelectorAll('.chip'), i;
                for (i = 0; i < chips.length; i++) if (chips[i].textContent === f.label) Focus.set(chips[i]);
            };
            seg.appendChild(chip);
        });
        head.appendChild(seg);
    }

    function menuNodes() { return $('topbar').querySelectorAll('.menu-item'); }

    function selectMenu(m, keepFocus) {
        var nodes = menuNodes(), i, row;
        currentMenu = m;
        for (i = 0; i < nodes.length; i++) nodes[i].classList.toggle('active', nodes[i].menu === m);
        clear(head);
        head.className = '';
        clear(grid);
        grid.className = '';
        list.token++;
        list.fetch = null;
        list.emptyText = '';
        clearTimeout(searchTimer);
        Home.stop();
        setStatus('');
        scroller.scrollTop = 0;
        Bd.set(null);

        if (m.key === 'home') {
            setMode('home');
            Home.render();
        } else if (m.key === 'cat') {
            setMode('grid');
            head.appendChild(el('h1', '', m.label));
            renderFilters();
            startList(function (page, cb) {
                Rezka.list(m.path, page, currentFilter === 'last' ? '' : currentFilter, cb);
            });
        } else if (m.key === 'search') {
            setMode('grid');
            renderSearch(keepFocus);
        } else if (m.key === 'history') {
            setMode('grid');
            head.appendChild(el('h1', '', 'Продовжити перегляд'));
            if (History.all().length) {
                row = el('div', 'row');
                button(row, '', 'Очистити історію', function () { clearHistory(reloadCurrent); });
                head.appendChild(row);
            }
            list.emptyText = 'Історія перегляду порожня';
            startList(function (page, cb) {
                cb(null, {
                    more: false,
                    items: History.all().map(function (h) {
                        return {
                            id: h.id, url: h.url, title: h.title, poster: h.poster, t: h.t, dur: h.dur,
                            misc: (h.season ? 'Сезон ' + h.season + ' · серія ' + h.episode + ' · ' : '') + fmt(h.t)
                        };
                    })
                });
            });
        } else if (m.key === 'settings') {
            setMode('plain');
            renderSettings();
        }
    }

    function renderSearch(keepFocus) {
        var input = el('input', 'field search focusable'), row = el('div', 'row'), hint = el('div', 'hint', SEARCH_HINT), lastQ = '';
        head.className = 'h-search';
        input.type = 'text';
        input.placeholder = 'Назва фільму або серіалу';
        // Запит ніде не зберігається: щоразу, коли відкриваєш «Пошук», поле порожнє.
        // Пошук запускається сам, щойно введено 3+ символи і набір на мить зупинився.
        var runSearch = function (focusFirst) {
            var q = input.value.replace(/^\s+|\s+$/g, '');
            clearTimeout(searchTimer);
            if (q.length < 3) {
                lastQ = '';
                list.token++;
                list.fetch = null;
                clear(grid);
                Bd.set(null);
                hint.textContent = SEARCH_HINT;
                setStatus(q.length ? 'Введіть щонайменше 3 символи' : '');
                return;
            }
            if (q === lastQ) {
                // Той самий запит уже виконано або виконується: лише переносимо фокус на результати.
                if (focusFirst) { if (grid.firstChild) Focus.set(grid.firstChild); else list.focusFirst = true; }
                return;
            }
            lastQ = q;
            hint.textContent = ''; // поки шукаємо, крутиться кільце на місці результатів
            startList(function (page, cb) {
                Rezka.search(q, page, function (err, res) {
                    if (page === 1 && q === lastQ) {
                        hint.textContent = !err && res.items.length ? 'Знайдено ' + res.items.length + (res.more ? '+' : '') : SEARCH_HINT;
                    }
                    cb(err, res);
                });
            }, focusFirst, true);
        };
        input.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(function () { runSearch(false); }, 600);
        });
        input.onSubmit = function () { runSearch(true); };
        row.appendChild(input);
        button(row, 'clear', 'Очистити', function () {
            input.value = '';
            runSearch(false);
            scroller.scrollTop = 0;
            Focus.set(input);
        });
        head.appendChild(row);
        head.appendChild(hint);
        if (!keepFocus) Focus.set(input);
    }

    function renderMenu() {
        MENU.forEach(function (m) {
            var n = el('div', 'menu-item focusable' + (m.icon ? ' icon' : ''), m.icon ? null : m.label);
            if (m.icon) { n.appendChild(icon(m.icon)); n.title = m.label; }
            n.menu = m;
            n.onActivate = function () { selectMenu(m); };
            (m.right ? $('topright') : $('menu')).appendChild(n);
        });
    }

    // Адреса сайту на картці налаштувань (якщо її зараз видно).
    function renderUser() {
        var d = $('s-domain');
        if (d) d.textContent = Net.domain();
    }

    /* ================= головна ================= */
    // Угорі — «вітрина» з п'яти тайтлів, які зараз дивляться; під нею полиці.
    var Home = { token: 0, items: [], idx: 0, timer: null, cache: {}, filled: false };

    Home.stop = function () {
        Home.token++;
        clearTimeout(Home.timer);
        Home.items = [];
    };

    Home.render = function () {
        var tk = Home.token, shelves;
        Home.filled = false;
        grid.className = 'home';
        grid.appendChild(Home.build());
        Home.resumeShelf();
        shelves = [
            Shelf('Зараз дивляться', function (p, cb) { Rezka.list('/', p, 'watching', cb); }),
            Shelf('Нові надходження', function (p, cb) { Rezka.list('/', p, '', cb); }),
            Shelf('Популярні', function (p, cb) { Rezka.list('/', p, 'popular', cb); })
        ];
        shelves.forEach(function (s) { grid.appendChild(s.box); });
        // Полиці вантажимо по черзі, щоб не смикати сайт трьома запитами одночасно.
        shelves[0].load(function (err, items) {
            if (tk !== Home.token) return;
            if (err) { clear(grid); grid.className = ''; showListError(err); return; }
            Home.setItems(items.slice(0, 5));
            shelves[1].load(function () { if (tk === Home.token) shelves[2].load(); });
        });
    };

    Home.build = function () {
        var h = el('div', 'hero swap empty'), t = el('div', 'hero-text'), a = el('div', 'actions hidden'), w = el('div', 'hero-wait');
        Home.el = h;
        Home.kick = t.appendChild(el('div', 'kicker'));
        Home.title = t.appendChild(el('div', 'big-title'));
        Home.orig = t.appendChild(el('div', 'orig'));
        Home.meta = t.appendChild(el('div', 'meta-line'));
        Home.desc = t.appendChild(el('div', 'desc'));
        Home.play = el('div', 'btn primary big focusable');
        Home.play.onActivate = function () { var it = Home.items[Home.idx]; if (it) Detail.open(it, { autoplay: true }); };
        a.appendChild(Home.play);
        button(a, 'big', 'Детальніше', function () { var it = Home.items[Home.idx]; if (it) Detail.open(it); });
        Home.actions = a;
        t.appendChild(a);
        h.appendChild(t);
        Home.poster = h.appendChild(el('img', 'hero-poster'));
        Home.poster.onerror = function () { Home.poster.style.visibility = 'hidden'; };
        Home.dots = h.appendChild(el('div', 'hero-dots'));
        // Поки вітрина порожня, кільце стоїть посередині неї.
        w.appendChild(ring('md'));
        h.appendChild(w);
        return h;
    };

    Home.setItems = function (items) {
        Home.items = items;
        clear(Home.dots);
        items.forEach(function () { Home.dots.appendChild(el('span')); });
        Home.dots.classList.toggle('hidden', items.length < 2);
        Home.show(0);
    };

    Home.details = function (it, cb) {
        var c = Home.cache[it.url];
        if (c && Date.now() - c.ts < 30 * 60000) { cb(c.d); return; }
        Rezka.details(it.url, function (err, d) {
            if (!err) Home.cache[it.url] = { d: d, ts: Date.now() };
            cb(err ? null : d);
        });
    };

    Home.show = function (i) {
        var it = Home.items[i], tk = Home.token;
        if (!it) return;
        Home.details(it, function (d) {
            if (tk !== Home.token) return;
            Home.el.classList.add('swap');
            setTimeout(function () {
                if (tk !== Home.token) return;
                Home.idx = i;
                Home.fill(it, d);
                Home.el.classList.remove('swap');
                Home.schedule();
            }, Home.filled ? 350 : 0);
        });
    };

    Home.fill = function (it, d) {
        Home.el.classList.remove('empty');
        var title = (d && d.title) || it.title, h = History.find(it.id), label = 'Дивитись', poster = (d && d.poster) || it.poster, i;
        Home.kick.textContent = (it.type ? typeName(it.type) + ' · ' : '') + 'Зараз дивляться';
        Home.title.textContent = title;
        Home.title.className = 'big-title' + titleSize(title);
        Home.orig.textContent = d ? d.orig : '';
        clear(Home.meta);
        fillMeta(Home.meta, d, it, false);
        Home.desc.textContent = d ? d.desc : '';
        if (h && h.season) label = 'Сезон ' + h.season + ' · Серія ' + h.episode;
        else if (h && h.t > 30) label = 'Продовжити з ' + fmt(h.t);
        clear(Home.play);
        Home.play.appendChild(icon('play'));
        Home.play.appendChild(document.createTextNode(label));
        Home.poster.style.visibility = '';
        if (poster) Home.poster.src = poster;
        Bd.set(poster);
        for (i = 0; i < Home.dots.children.length; i++) Home.dots.children[i].className = i === Home.idx ? 'on' : '';
        Home.actions.classList.remove('hidden');
        Home.filled = true;
    };

    // Вітрина гортається сама, поки фокус не на ній і сторінку не прокручено вниз.
    Home.schedule = function () {
        var tk = Home.token;
        clearTimeout(Home.timer);
        if (Home.items.length < 2) return;
        Home.timer = setTimeout(function () {
            if (tk !== Home.token) return;
            var busy = top().el !== $('main') || document.hidden || scroller.scrollTop > 40 || (Focus.cur && Home.el.contains(Focus.cur));
            if (busy) Home.schedule();
            else Home.show((Home.idx + 1) % Home.items.length);
        }, 9000);
    };

    Home.resumeShelf = function () {
        var hist = History.all().slice(0, 15), box, row;
        if (!hist.length) return;
        box = el('div', 'shelf');
        box.appendChild(el('h2', '', 'Продовжити перегляд'));
        row = el('div', 'row-h');
        hist.forEach(function (h) { row.appendChild(makeResume(h)); });
        row.appendChild(el('span', 'row-end'));
        box.appendChild(row);
        grid.appendChild(box);
    };

    function makeResume(h) {
        var c = el('div', 'rcard focusable'), img = el('img'), b = el('div', 'rc-body'), bar = el('div', 'rc-bar'), fill = el('div'), left = '';
        img.onerror = function () { img.style.visibility = 'hidden'; };
        if (h.poster) img.src = h.poster;
        c.appendChild(img);
        b.appendChild(el('div', 'rc-title', h.title));
        b.appendChild(el('div', 'rc-meta', h.season ? 'Сезон ' + h.season + ' · Серія ' + h.episode : h.t ? 'Зупинено на ' + fmt(h.t) : 'Фільм'));
        if (h.dur && h.t) {
            fill.style.width = Math.min(100, Math.round(h.t / h.dur * 100)) + '%';
            left = 'Залишилось ' + Math.max(1, Math.round((h.dur - h.t) / 60)) + ' хв';
        }
        bar.appendChild(fill);
        b.appendChild(bar);
        b.appendChild(el('div', 'rc-left', left));
        c.appendChild(b);
        c.onActivate = function () { Detail.open({ id: h.id, url: h.url, title: h.title, poster: h.poster }, { autoplay: true }); };
        return c;
    }

    // Горизонтальна полиця з карток, що догружається, коли фокус підходить до кінця.
    function Shelf(title, fetch) {
        var s = { page: 0, more: true, loading: false, tk: Home.token }, row = el('div', 'row-h'), end = el('span', 'row-end');
        s.box = el('div', 'shelf hidden');
        s.box.appendChild(el('h2', '', title));
        row.appendChild(end);
        s.box.appendChild(row);
        // Полицю догортали пальцем майже до кінця — догружаємо, як і при русі фокуса.
        row.addEventListener('scroll', function () {
            if (row.scrollLeft + row.clientWidth * 2 > row.scrollWidth) s.load();
        });
        function onFocus(c) {
            var idx = Array.prototype.indexOf.call(row.children, c);
            if (idx >= row.children.length - 8) s.load();
        }
        s.load = function (done) {
            if (s.loading || !s.more) return;
            s.loading = true;
            fetch(s.page + 1, function (err, res) {
                if (s.tk !== Home.token) return;
                s.loading = false;
                if (err) { s.more = false; if (done) done(err); return; }
                s.page++;
                s.more = res.more && res.items.length > 0;
                res.items.forEach(function (it) { row.insertBefore(makeCard(it, { mixed: true, onFocus: onFocus }), end); });
                if (row.children.length > 1) s.box.classList.remove('hidden');
                if (done) done(null, res.items);
            });
        };
        return s;
    }

    /* ================= налаштування й акаунт ================= */
    function sGroup(parent, title) {
        var g = el('div', 's-group'), box = el('div', 's-box');
        g.appendChild(el('div', 's-gtitle', title));
        g.appendChild(box);
        parent.appendChild(g);
        return box;
    }
    // Рядок налаштувань; з opts.fn він стає кнопкою.
    function sRow(label, val, opts) {
        opts = opts || {};
        var r = el('div', 's-row' + (opts.fn ? ' focusable' : '') + (opts.danger ? ' danger' : '')), v;
        r.appendChild(el('span', '', label));
        if (val !== null && val !== undefined) {
            v = el('span', 'val', val);
            if (opts.chev) v.appendChild(icon('chev'));
            r.appendChild(v);
        }
        if (opts.fn) r.onActivate = opts.fn;
        return r;
    }
    function sLine(parent, state, text) {
        var l = el('div', 's-line'), dot = el('i', state), t = el('span', '', text);
        l.appendChild(dot);
        l.appendChild(t);
        parent.appendChild(l);
        return { set: function (st, txt) { dot.className = st; t.textContent = txt; } };
    }

    // Перемальовує налаштування й лишає фокус на тому самому рядку (або найближчому).
    function refreshSettings() {
        if (!currentMenu || currentMenu.key !== 'settings') return;
        var all = grid.querySelectorAll('.focusable'), idx = Array.prototype.indexOf.call(all, top().last);
        renderSettings();
        all = grid.querySelectorAll('.focusable');
        if (top().el !== $('main')) return;
        Focus.set(idx >= 0 && all.length ? all[Math.min(idx, all.length - 1)] : activeMenuItem());
    }

    var settingsToken = 0;
    function renderSettings() {
        var user = Store.get('user', null), pref = Store.get('quality', 'max'), n = History.all().length, tk = ++settingsToken,
            left = el('div', 's-left'), right = el('div', 's-right'), card = el('div', 's-card'), lines = el('div', 's-lines'),
            dom = el('div', 's-domain', Net.domain()), box, row, seg, conn, acc;
        clear(head);
        clear(grid);
        grid.className = 'settings';

        left.appendChild(el('h1', '', 'Налаштування'));
        card.appendChild(el('div', 's-kicker', 'Сайт'));
        dom.id = 's-domain';
        card.appendChild(dom);
        conn = sLine(lines, 'wait', 'Перевіряю з\'єднання…');
        acc = sLine(lines, user ? 'wait' : 'off', user ? 'Вхід виконано' : 'Без входу в акаунт');
        sLine(lines, '', 'DNS через HTTPS · Cloudflare');
        card.appendChild(lines);
        left.appendChild(card);
        left.appendChild(el('div', 's-note', 'Каталог і сторінки застосунок отримує через захищений DNS (Cloudflare, запасний — Google), тож DNS-блокування провайдера на них не діє.'));
        // Стан з'єднання й сесії — одним запитом головної сторінки сайту.
        Rezka.checkAuth(function (err, ok) {
            if (tk !== settingsToken || !document.body.contains(card)) return;
            if (err) { conn.set('bad', 'Немає з\'єднання: ' + err); if (user) acc.set('off', 'Вхід виконано'); return; }
            conn.set('', 'З\'єднання працює');
            if (user) acc.set(ok ? '' : 'bad', ok ? 'Вхід виконано · сесія дійсна' : 'Сесія недійсна — увійдіть знову');
        });

        box = sGroup(right, 'Акаунт');
        if (user) {
            box.appendChild(sRow('HDrezka', user));
            box.appendChild(sRow('Перевірити сесію', '', { fn: function () {
                toastBusy('Перевіряю сесію');
                Rezka.checkAuth(function (err, ok) {
                    toast(err ? String(err) : ok ? 'Сесія дійсна' : 'Сесія недійсна — увійдіть знову');
                    if (!err && !ok) { Store.set('user', null); refreshSettings(); }
                });
            } }));
            box.appendChild(sRow('Вийти з акаунта', null, { danger: true, fn: function () {
                Net.clearCookies();
                Store.set('user', null);
                refreshSettings();
            } }));
        } else {
            box.appendChild(sRow('Увійти в акаунт', 'Преміум-озвучки та якості', { chev: true, fn: function () {
                Auth.prompt(refreshSettings);
            } }));
        }

        box = sGroup(right, 'Відтворення');
        row = el('div', 's-row tall');
        row.appendChild(el('span', '', 'Якість за замовчуванням'));
        seg = el('div', 'seg grp');
        [['max', 'Найвища'], ['1080p', '1080p'], ['720p', '720p'], ['480p', '480p'], ['360p', '360p']].forEach(function (q) {
            var chip = el('div', 'chip focusable' + (q[0] === pref ? ' active' : ''), q[1]);
            chip.onActivate = function () {
                Store.set('quality', q[0]);
                var all = seg.children, i;
                for (i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === chip);
            };
            seg.appendChild(chip);
        });
        row.appendChild(seg);
        box.appendChild(row);

        box = sGroup(right, 'Сайт');
        box.appendChild(sRow('Дзеркало', Net.domain(), { chev: true, fn: function () { Mirror.prompt(refreshSettings); } }));
        box.appendChild(sRow('DNS', 'Через HTTPS · Cloudflare, запасний Google'));

        box = sGroup(right, 'Історія перегляду');
        box.appendChild(sRow('Фільмів і серіалів в історії', String(n)));
        if (n) box.appendChild(sRow('Очистити історію', null, { danger: true, fn: function () { clearHistory(refreshSettings); } }));

        grid.appendChild(left);
        grid.appendChild(right);
    }

    // Очищення всієї історії — з підтвердженням; фокус за замовчуванням на «Скасувати».
    function clearHistory(after) {
        openMenu('Очистити історію?', [
            { label: 'Так, очистити', yes: true, danger: true },
            { label: 'Скасувати', focus: true }
        ], function (o) {
            if (!o.yes) return;
            Store.set('history', []);
            Store.set('seen', {});
            toast('Історію перегляду очищено');
            if (after) after();
        }, 'Зникнуть місця зупинки й позначки переглянутих серій.');
    }

    /* ================= сторінка фільму / серіалу ================= */
    var Detail = { token: 0, d: null, item: null, tr: null, season: null };

    // opts.autoplay — одразу продовжити перегляд (вітрина, «Продовжити перегляд»).
    Detail.open = function (item, opts) {
        var body = $('detail-body'), tk = ++Detail.token;
        Detail.item = item;
        Detail.d = null;
        clear(body);
        body.appendChild(el('div', 'd-loading busy'));
        body.firstChild.appendChild(ring('md'));
        body.scrollTop = 0;
        DBd.set(item.poster);
        openLayer($('detail'), function () { Detail.token++; });
        Rezka.details(item.url, function (err, d) {
            if (tk !== Detail.token) return;
            if (err === Net.AUTH) {
                closeLayer();
                Auth.required(function () { Detail.open(item, opts); });
                return;
            }
            if (err) { clear(body); body.appendChild(el('div', 'd-loading', String(err))); return; }
            Detail.d = d;
            var h = History.find(item.id);
            function show() {
                var rp;
                if (d.isSeries) {
                    Detail.season = (h && d.episodes[h.season]) ? h.season : (d.seasons[0] && d.seasons[0].id);
                }
                Detail.render();
                if (opts && opts.autoplay && !d.unavailable) {
                    rp = Detail.resumePoint();
                    if (rp) Detail.play(rp.season, rp.episode, rp.t);
                }
            }
            Detail.tr = d.translators ? Detail.pickTranslator(d) : null;
            // Список серій на сторінці належить типовій озвучці сайту; для іншої його треба запитати окремо.
            if (d.isSeries && Detail.tr && Detail.tr.id !== d.translator) {
                Rezka.episodes(d, Detail.tr, function (err2, ep) {
                    if (tk !== Detail.token) return;
                    if (err2) {
                        // Не вдалося — лишаємось на типовій озвучці сайту, її серії вже є.
                        d.translators.forEach(function (t) { if (t.id === d.translator) Detail.tr = t; });
                    } else {
                        d.seasons = ep.seasons;
                        d.episodes = ep.episodes;
                    }
                    show();
                });
            } else {
                show();
            }
        });
    };

    // Яку озвучку ввімкнути: обрану користувачем для цього тайтла, інакше українську,
    // інакше типову для сайту. Без входу в акаунт преміум-озвучки пропускаємо.
    Detail.pickTranslator = function (d) {
        var list = d.translators, logged = !!Store.get('user', null), chosen = null, i;
        function ok(t) { return logged || !t.prem; }
        function find(test) {
            for (var k = 0; k < list.length; k++) if (ok(list[k]) && test(list[k])) return list[k];
            return null;
        }
        var saved = Store.get('trChoice', []);
        for (i = 0; i < saved.length; i++) if (saved[i].id === d.id) chosen = saved[i].tr;
        return (chosen && find(function (t) { return t.id === chosen; })) ||
            find(function (t) { return t.ua; }) ||
            find(function (t) { return t.id === d.translator; }) ||
            find(function () { return true; }) || list[0];
    };

    // Запам'ятовує озвучку, яку користувач сам обрав для тайтла.
    Detail.rememberTranslator = function (t) {
        var id = Detail.d.id, saved = Store.get('trChoice', []).filter(function (x) { return x.id !== id; });
        saved.unshift({ id: id, tr: t.id });
        Store.set('trChoice', saved.slice(0, 500));
    };

    Detail.resumePoint = function () {
        var d = Detail.d, h = History.find(Detail.item.id);
        if (d.isSeries) {
            if (h && d.episodes[h.season]) return { season: h.season, episode: h.episode, t: h.t || 0 };
            var s = d.seasons[0];
            return s && d.episodes[s.id] ? { season: s.id, episode: d.episodes[s.id][0].id, t: 0 } : null;
        }
        return { t: h ? h.t || 0 : 0 };
    };

    Detail.play = function (season, episode, startAt) {
        Player.open({ d: Detail.d, item: Detail.item, tr: Detail.tr, season: season, episode: episode, startAt: startAt || 0 });
    };

    function trSubtitle(trs) {
        var ua = false;
        trs.forEach(function (t) { if (t.ua) ua = true; });
        return trs.length + ' ' + plural(trs.length, 'варіант', 'варіанти', 'варіантів') + (ua ? ' · UA — українська озвучка' : '');
    }

    Detail.pickTr = function () {
        var d = Detail.d;
        openMenu('Озвучка', d.translators.map(function (t) {
            return { label: t.name, ua: t.ua, prem: t.prem, active: t === Detail.tr, t: t };
        }), function (o) {
            var t = o.t;
            if (t === Detail.tr) return;
            if (t.prem && !Store.get('user', null)) {
                toast('Ця озвучка лише для преміум-акаунта — спершу увійдіть');
                Auth.prompt(function () { Detail.setTranslator(t); });
                return;
            }
            Detail.setTranslator(t);
        }, trSubtitle(d.translators));
    };

    function addPeople(box, label, names) {
        var line = el('div');
        line.appendChild(el('b', '', label));
        line.appendChild(document.createTextNode(names));
        box.appendChild(line);
    }

    Detail.render = function (focusSel) {
        var d = Detail.d, item = Detail.item, body = $('detail-body'), hero = el('div', 'd-hero'), t = el('div', 'd-text'),
            img = el('img', 'd-poster'), row = el('div', 'actions'), meta = el('div', 'meta-line'),
            poster = d.poster || item.poster, title = d.title || item.title, kick = [], h = History.find(item.id),
            ppl, rp, label, playBtn, trBtn, nm, sec, sbar, tiles, seg, eps, seen, nSeen = 0;
        clear(body);
        DBd.set(poster);
        img.onerror = function () { img.style.visibility = 'hidden'; };
        if (poster) img.src = poster;
        hero.appendChild(img);

        kick.push(typeName(item.type) || (d.isSeries ? 'Серіал' : 'Фільм'));
        if (d.isSeries && d.seasons && d.seasons.length) kick.push(d.seasons.length + ' ' + plural(d.seasons.length, 'сезон', 'сезони', 'сезонів'));
        if (d.age) kick.push(d.age);
        t.appendChild(el('div', 'kicker', kick.join(' · ')));
        t.appendChild(el('div', 'big-title' + titleSize(title), title));
        if (d.orig) t.appendChild(el('div', 'orig', d.orig));
        fillMeta(meta, d, item, true);
        t.appendChild(meta);
        if (d.desc) t.appendChild(el('div', 'desc', d.desc));
        if (d.directors || (d.cast && d.cast.length)) {
            ppl = el('div', 'd-people');
            if (d.directors) addPeople(ppl, d.directors.indexOf(',') > 0 ? 'Режисери' : 'Режисер', d.directors);
            if (d.cast && d.cast.length) addPeople(ppl, 'У ролях', d.cast.slice(0, 12).join(', '));
            t.appendChild(ppl);
        }

        if (d.unavailable) {
            t.appendChild(el('div', 'd-note', 'Відео поки недоступне (анонс або обмеження за регіоном).'));
            button(row, '', 'Назад', closeLayer);
        } else {
            rp = Detail.resumePoint();
            if (rp) {
                label = 'Дивитись';
                if (d.isSeries) label = 'Сезон ' + rp.season + ' · Серія ' + rp.episode + (rp.t > 30 ? ' · з ' + fmt(rp.t) : '');
                else if (rp.t > 30) label = 'Продовжити з ' + fmt(rp.t);
                playBtn = el('div', 'btn primary big focusable');
                playBtn.appendChild(icon('play'));
                playBtn.appendChild(document.createTextNode(label));
                playBtn.onActivate = function () { Detail.play(rp.season, rp.episode, rp.t); };
                row.appendChild(playBtn);
                if (!d.isSeries && rp.t > 30) button(row, 'big', 'Спочатку', function () { Detail.play(null, null, 0); });
            }
            if (d.translators.length > 1) {
                trBtn = el('div', 'btn big focusable');
                trBtn.appendChild(el('span', 'lbl', 'Озвучка'));
                nm = el('span', 'nm', Detail.tr.name);
                trBtn.appendChild(nm);
                trBtn.appendChild(icon('down', 'down'));
                trBtn.setAttribute('data-k', 'tr');
                trBtn.onActivate = Detail.pickTr;
                row.appendChild(trBtn);
            }
        }
        t.appendChild(row);
        hero.appendChild(t);
        body.appendChild(hero);

        if (!d.unavailable && d.isSeries) {
            eps = d.episodes[Detail.season] || [];
            seen = Seen.list(item.id);
            sec = el('div', 'd-section');
            sbar = el('div', 'd-sbar');
            tiles = el('div', 'd-eps');
            if (d.seasons.length > 1) {
                seg = el('div', 'seg grp');
                d.seasons.forEach(function (s) {
                    var chip = el('div', 'chip focusable' + (s.id === Detail.season ? ' active' : ''), s.name);
                    chip.setAttribute('data-k', 's' + s.id);
                    chip.onActivate = function () { Detail.season = s.id; Detail.render('s' + s.id); };
                    seg.appendChild(chip);
                });
                sbar.appendChild(seg);
            } else {
                sbar.appendChild(el('div', 'd-stitle', 'Серії'));
            }
            eps.forEach(function (e) {
                var cur = h && h.season === Detail.season && h.episode === e.id, done = seen.indexOf(Detail.season + ':' + e.id) >= 0,
                    tile = el('div', 'ep focusable' + (cur ? ' cur' : '') + (done ? ' seen' : '')), bar;
                if (done) nSeen++;
                tile.setAttribute('data-k', 'e' + e.id);
                tile.appendChild(el('div', 'num', pad2(e.id)));
                if (done) tile.appendChild(el('div', 'mark', '✓'));
                tile.appendChild(el('div', 'lbl', /^\d+$/.test(e.id) ? 'Серія ' + e.id : e.name));
                if (done || (cur && h.dur && h.t)) {
                    bar = el('div', 'bar');
                    bar.style.width = done ? '100%' : Math.min(100, Math.round(h.t / h.dur * 100)) + '%';
                    tile.appendChild(bar);
                }
                tile.onActivate = function () { Detail.play(Detail.season, e.id, cur ? h.t : 0); };
                tiles.appendChild(tile);
            });
            sbar.appendChild(el('div', 'd-scount', eps.length + ' ' + plural(eps.length, 'серія', 'серії', 'серій') + (nSeen ? ' · переглянуто ' + nSeen : '')));
            sec.appendChild(sbar);
            sec.appendChild(tiles);
            body.appendChild(sec);
        }
        var f = focusSel ? body.querySelector('[data-k="' + focusSel + '"]') : null;
        Focus.set(f || playBtn || Focus.first());
    };

    Detail.setTranslator = function (t) {
        var d = Detail.d;
        if (!d.isSeries) { Detail.tr = t; Detail.rememberTranslator(t); Detail.render('tr'); return; }
        toastBusy();
        Rezka.episodes(d, t, function (err, ep) {
            toastIdle();
            if (err) { toast(String(err)); return; }
            Detail.tr = t;
            Detail.rememberTranslator(t);
            d.seasons = ep.seasons;
            d.episodes = ep.episodes;
            if (!d.episodes[Detail.season]) Detail.season = d.seasons[0] && d.seasons[0].id;
            Detail.render('tr');
        });
    };

    /* ================= плеєр ================= */
    var video = $('video'), ui = $('p-ui');
    var Player = { active: false, ctx: null, token: 0, qualities: [], q: null, urls: [], urlIdx: 0, pendingSeek: 0,
        uiTimer: null, lastSave: 0, seekCount: 0, seekTs: 0, target: null, seekTimer: null };

    function spinner(on) { $('p-spinner').classList.toggle('hidden', !on); syncCenter(); }
    function pmsg(t) { $('p-msg').textContent = t || ''; $('p-msg').classList.toggle('hidden', !t); syncCenter(); }
    // Значок play по центру видно лише коли відео справді стоїть на паузі:
    // не під час завантаження, не після кінця серії і не поверх повідомлення про помилку.
    // Велика кнопка по центру: ▶ на паузі. На сенсорному екрані під час перегляду там же
    // ❚❚, поки видно панель, — пауза одним дотиком. Лише якщо панель відкрили дотиком чи
    // кліком: деякі приставки з пультом вважають себе планшетами, і з пультом усе має
    // лишатися як на телевізорі (пауза кнопкою OK).
    var byPointer = false;
    function syncCenter() {
        var ready = Player.active && !video.ended && video.readyState >= 2 &&
            $('p-spinner').classList.contains('hidden') && $('p-msg').classList.contains('hidden');
        var pauseBtn = TOUCH && byPointer && !video.paused && !ui.classList.contains('off');
        $('p-center').classList.toggle('hidden', !(ready && (video.paused || pauseBtn)));
        $('p-center').classList.toggle('pause', pauseBtn);
    }
    function setPlayIcon() {
        var b = $('p-play');
        clear(b);
        b.appendChild(icon(video.paused ? 'play' : 'pause'));
        b.title = video.paused ? 'Грати' : 'Пауза';
    }
    $('p-prev').appendChild(icon('prev'));
    $('p-next').appendChild(icon('next'));
    setPlayIcon();

    /* ---------- міні-прев'ю: кадр і час над смугою прогресу ---------- */
    // Кадри беремо з мініатюр, які сайт готує для кожної серії (спрайти + WebVTT).
    var Preview = { cues: null, W: 15 };
    Preview.reset = function () { Preview.cues = null; Preview.hide(); };
    Preview.load = function (url, tk) {
        if (!url) return;
        Rezka.thumbs(url, function (err, cues) {
            if (err || tk !== Player.token || !cues.length) return;
            Preview.cues = cues;
            // Спрайтів небагато (кілька на серію) — завантажуємо заздалегідь, щоб прев'ю з'являлось одразу.
            var seen = {};
            cues.forEach(function (c) { if (!seen[c.url]) { seen[c.url] = true; (new Image()).src = c.url; } });
        });
    };
    Preview.cue = function (t) {
        var cs = Preview.cues, i;
        if (!cs) return null;
        for (i = 0; i < cs.length; i++) if (t < cs[i].end) return cs[i];
        return cs[cs.length - 1];
    };
    // withTarget — перемотка кнопками: мітка цілі на смузі й різниця з поточним моментом.
    Preview.show = function (t, withTarget) {
        var dur = video.duration;
        if (!dur) return;
        var bar = $('p-bar'), box = $('p-preview'), thumb = $('p-thumb'), c = Preview.cue(t), img, k;
        var r = rem(), half = Preview.W / 2 * r;
        var cur = video.currentTime, br = bar.getBoundingClientRect(), x = t / dur * br.width;
        if (c) {
            img = thumb.firstChild;
            if (!img) { img = el('img'); thumb.appendChild(img); }
            k = Preview.W * r / c.w;
            thumb.style.height = Math.round(c.h * k) + 'px';
            if (img.getAttribute('src') !== c.url) img.src = c.url;
            img.style.left = (-c.x * k) + 'px';
            img.style.top = (-c.y * k) + 'px';
            img.style.webkitTransform = img.style.transform = 'scale(' + k + ')';
        }
        thumb.classList.toggle('hidden', !c);
        $('p-pt').textContent = fmt(t);
        $('p-pdelta').textContent = withTarget ? (t >= cur ? '+' : '−') + fmt(Math.abs(t - cur)) : '';
        $('p-hint').textContent = withTarget ? '←  →  перемотка · OK — перейти зараз' : '';
        $('p-target').classList.toggle('hidden', !withTarget);
        $('p-span').classList.toggle('hidden', !withTarget);
        if (withTarget) {
            $('p-target').style.left = (t / dur * 100) + '%';
            $('p-span').style.left = (Math.min(t, cur) / dur * 100) + '%';
            $('p-span').style.width = (Math.abs(t - cur) / dur * 100) + '%';
        }
        // Біля країв екрана прев'ю не виходить за межі, хоча мітка цілі йде до самого краю.
        x = Math.max(half + r - br.left, Math.min(window.innerWidth - r - half - br.left, x));
        box.style.left = x + 'px';
        box.classList.remove('hidden');
    };
    Preview.hide = function () {
        $('p-preview').classList.add('hidden');
        $('p-target').classList.add('hidden');
        $('p-span').classList.add('hidden');
        $('p-hint').textContent = '';
    };

    Player.open = function (ctx) {
        Player.ctx = ctx;
        Player.active = true;
        openLayer($('player'), Player.onClose);
        Focus.set($('p-bar'));
        Player.load(ctx.startAt);
    };

    Player.subtitle = function () {
        var c = Player.ctx, parts = [];
        if (c.d.isSeries) parts.push('Сезон ' + c.season + ' · Серія ' + c.episode);
        if (c.d.translators.length > 1) parts.push(c.tr.name);
        return parts.join(' · ');
    };

    // Сусідня серія (dir = 1 або -1), з переходом між сезонами.
    Player.neighbour = function (dir) {
        var c = Player.ctx, d = c.d, i, si, eps;
        if (!d.isSeries) return null;
        eps = d.episodes[c.season] || [];
        for (i = 0; i < eps.length; i++) if (eps[i].id === c.episode) break;
        if (eps[i + dir]) return { season: c.season, episode: eps[i + dir].id };
        for (si = 0; si < d.seasons.length; si++) if (d.seasons[si].id === c.season) break;
        var ns = d.seasons[si + dir];
        if (!ns || !d.episodes[ns.id] || !d.episodes[ns.id].length) return null;
        eps = d.episodes[ns.id];
        return { season: ns.id, episode: dir > 0 ? eps[0].id : eps[eps.length - 1].id };
    };

    Player.load = function (startAt) {
        var c = Player.ctx, tk = ++Player.token;
        $('p-title').textContent = c.d.title || c.item.title;
        $('p-sub').textContent = Player.subtitle();
        $('p-prev').classList.toggle('hidden', !Player.neighbour(-1));
        $('p-next').classList.toggle('hidden', !Player.neighbour(1));
        $('p-eps').classList.toggle('hidden', !c.d.isSeries);
        $('p-tr').classList.toggle('hidden', c.d.translators.length < 2);
        $('p-fill').style.width = '0';
        $('p-knob').style.left = '0';
        $('p-cur').textContent = '0:00';
        $('p-dur').textContent = '';
        Player.cancelSeek();
        Preview.reset();
        pmsg('');
        spinner(true);
        Player.showUI();
        Rezka.stream(c.d, c.tr, c.season, c.episode, function (err, res) {
            if (tk !== Player.token || !Player.active) return;
            if (err === Net.AUTH) { closeLayer(); Auth.required(); return; }
            if (err) { spinner(false); pmsg(String(err)); return; }
            if (res.stub) {
                // Усі якості ведуть на одну заглушку: озвучка потребує преміум-підписки.
                spinner(false);
                c.tr.prem = true;
                pmsg('Озвучка «' + c.tr.name + '» доступна лише з преміум-підпискою. Оберіть іншу кнопкою «Озвучка».');
                return;
            }
            var logged = !!Store.get('user', null);
            var qs = res.qualities.filter(function (q) { return !q.locked && (logged || !q.prem); });
            if (!qs.length) qs = res.qualities;
            Player.qualities = qs;
            Preview.load(res.thumbs, tk);
            Player.setQuality(Player.pickQuality(qs), startAt || 0);
        });
    };

    Player.pickQuality = function (qs) {
        var pref = Store.get('quality', 'max'), want = parseInt(pref, 10), best = null, i, n;
        if (pref === 'max' || isNaN(want)) return qs[qs.length - 1];
        for (i = 0; i < qs.length; i++) {
            n = parseInt(qs[i].label, 10);
            if (!qs[i].prem && n <= want) best = qs[i];
        }
        return best || qs[0];
    };

    Player.setQuality = function (q, at) {
        var mp4 = [], hls = [], b = $('p-quality');
        Player.q = q;
        q.urls.forEach(function (u) { (/\.m3u8/.test(u) ? hls : mp4).push(u); });
        Player.urls = mp4.concat(hls); // спершу прямий mp4, HLS — запасний варіант
        Player.urlIdx = 0;
        Player.pendingSeek = at || 0;
        clear(b);
        b.appendChild(el('span', 'lbl', 'Якість'));
        b.appendChild(document.createTextNode(q.label));
        Player.start();
    };

    Player.start = function () {
        spinner(true);
        video.src = Player.urls[Player.urlIdx];
        video.load();
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
    };

    Player.save = function () {
        var c = Player.ctx;
        if (!c || !video.duration || video.currentTime < 5) return;
        var ended = video.currentTime > video.duration - 20;
        if (c.season && video.currentTime > video.duration * 0.9) Seen.mark(c.item.id, c.season, c.episode);
        History.save({
            id: c.item.id, url: c.item.url, title: c.d.title || c.item.title, poster: c.item.poster || c.d.poster,
            tr: c.tr.id, season: c.season || null, episode: c.episode || null,
            t: ended ? 0 : Math.floor(video.currentTime), dur: Math.floor(video.duration)
        });
    };

    Player.onClose = function () {
        Player.save();
        Player.active = false;
        Player.token++;
        clearTimeout(Player.uiTimer);
        Player.cancelSeek();
        Preview.reset();
        video.pause();
        video.removeAttribute('src');
        video.load();
        spinner(false);
        if (Detail.d && top().el === $('detail')) Detail.render();
    };

    Player.showUI = function () {
        ui.classList.remove('off');
        clearTimeout(Player.uiTimer);
        Player.uiTimer = setTimeout(function () {
            if (Player.active && !video.paused && top().el === $('player') && Player.target === null) {
                ui.classList.add('off');
                Preview.hide();
                Focus.set($('p-bar'));
            }
        }, 5000);
    };

    Player.hideUI = function () {
        Player.commitSeek();
        Preview.hide();
        clearTimeout(Player.uiTimer);
        ui.classList.add('off');
        Focus.set($('p-bar'));
    };

    Player.toggle = function () {
        if (video.paused) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
        else video.pause();
    };

    Player.seek = function (dir) {
        var now = Date.now(), step;
        Player.seekCount = now - Player.seekTs < 700 ? Player.seekCount + 1 : 0;
        Player.seekTs = now;
        step = Player.seekCount > 10 ? 60 : Player.seekCount > 4 ? 30 : 10;
        Player.seekBy(dir * step);
    };

    // Перемотка кнопками накопичується: спершу прев'ю моменту, куди перемотуємо,
    // а відео переходить туди, коли кнопку на мить відпустили (або одразу по OK).
    Player.seekBy = function (delta) {
        if (!video.duration) return;
        var base = Player.target !== null ? Player.target : video.currentTime;
        Player.target = Math.max(0, Math.min(video.duration - 2, base + delta));
        Preview.show(Player.target, true);
        clearTimeout(Player.seekTimer);
        Player.seekTimer = setTimeout(Player.commitSeek, 900);
    };
    Player.commitSeek = function () {
        clearTimeout(Player.seekTimer);
        if (Player.target === null) return;
        video.currentTime = Player.target;
        Player.target = null;
        Preview.hide();
        Player.showUI();
    };
    Player.cancelSeek = function () {
        clearTimeout(Player.seekTimer);
        Player.target = null;
        Preview.hide();
    };

    Player.go = function (dir) {
        var n = Player.neighbour(dir);
        if (!n) return;
        Player.save();
        Player.ctx.season = n.season;
        Player.ctx.episode = n.episode;
        Player.load(0);
    };

    // Вибір серії просто з плеєра; інші сезони — угорі списку.
    Player.pickEpisode = function (s) {
        var c = Player.ctx, d = c.d, opts = [], name = 'Сезон ' + s;
        d.seasons.forEach(function (x) {
            var n = (d.episodes[x.id] || []).length;
            if (x.id === s) name = x.name;
            else opts.push({ label: x.name, season: x.id, note: n + ' ' + plural(n, 'серія', 'серії', 'серій') });
        });
        (d.episodes[s] || []).forEach(function (e) {
            opts.push({ label: /^\d+$/.test(e.id) ? 'Серія ' + e.id : e.name, ep: e.id, active: s === c.season && e.id === c.episode });
        });
        openMenu(name, opts, function (o) {
            if (o.season) { Player.pickEpisode(o.season); return; }
            if (s === c.season && o.ep === c.episode) return;
            Player.save();
            c.season = s;
            c.episode = o.ep;
            Player.load(0);
        }, d.seasons.length > 1 ? 'Інші сезони — угорі списку' : '');
    };

    // Зміна озвучки просто з плеєра: продовжуємо з того самого моменту.
    Player.pickTranslator = function () {
        var c = Player.ctx;
        openMenu('Озвучка', c.d.translators.map(function (t) {
            return { label: t.name, ua: t.ua, prem: t.prem, active: t === c.tr, t: t };
        }), function (o) {
            if (o.t === c.tr) return;
            if (o.t.prem && !Store.get('user', null)) { toast('Ця озвучка лише для преміум-акаунта — увійдіть у налаштуваннях'); return; }
            Player.switchTr(o.t, video.currentTime || Player.pendingSeek || 0);
        }, trSubtitle(c.d.translators));
    };
    Player.switchTr = function (t, at) {
        var c = Player.ctx, d = c.d;
        Player.save();
        if (!d.isSeries) {
            c.tr = Detail.tr = t;
            Detail.rememberTranslator(t);
            Player.load(at);
            return;
        }
        toastBusy();
        Rezka.episodes(d, t, function (err, ep) {
            toastIdle();
            if (!Player.active || Player.ctx !== c) return;
            if (err) { toast(String(err)); return; }
            d.seasons = ep.seasons;
            d.episodes = ep.episodes;
            c.tr = Detail.tr = t;
            Detail.rememberTranslator(t);
            var has = (d.episodes[c.season] || []).some(function (e) { return e.id === c.episode; });
            if (has) $('toast').classList.add('hidden');
            else if (d.seasons.length && d.episodes[d.seasons[0].id]) {
                toast('У цій озвучці немає серії ' + c.episode + ' — вмикаю першу доступну');
                c.season = d.seasons[0].id;
                c.episode = d.episodes[c.season][0].id;
                at = 0;
            }
            if (Detail.d === d && d.episodes[Detail.season] === undefined) Detail.season = c.season;
            Player.load(at);
        });
    };

    // Повертає true, якщо клавішу оброблено плеєром.
    Player.key = function (k) {
        var hiddenUI = ui.classList.contains('off'), onBar = Focus.cur === $('p-bar');
        // Будь-яка інша кнопка спершу завершує розпочату перемотку.
        if (Player.target !== null && k !== 37 && k !== 39 && k !== 13 && k !== 417 && k !== 412) Player.commitSeek();
        Player.showUI();
        if (k === 415) { if (video.paused) Player.toggle(); return true; }
        if (k === 10252) { Player.toggle(); return true; }   // одна кнопка «Пуск/пауза» (Android)
        if (k === 19) { if (!video.paused) Player.toggle(); return true; }
        if (k === 413) { closeLayer(); return true; }
        if (k === 417) { Player.seekBy(60); return true; }
        if (k === 412) { Player.seekBy(-60); return true; }
        if (hiddenUI || onBar) {
            if (k === 37) { Player.seek(-1); return true; }
            if (k === 39) { Player.seek(1); return true; }
            if (k === 13) { if (Player.target !== null) Player.commitSeek(); else Player.toggle(); return true; }
            // «Вгору» зі смуги прогресу ховає панель керування — і під час відтворення, і на паузі.
            // Коли панель схована, будь-яка кнопка (зокрема «Вгору») повертає її.
            if (k === 38) { if (!hiddenUI) Player.hideUI(); return true; }
            if (k === 40 && hiddenUI) return true;
        }
        return false;
    };

    $('p-bar').onActivate = Player.toggle;
    $('p-play').onActivate = Player.toggle;
    $('p-prev').onActivate = function () { Player.go(-1); };
    $('p-next').onActivate = function () { Player.go(1); };
    $('p-eps').onActivate = function () { Player.pickEpisode(Player.ctx.season); };
    $('p-tr').onActivate = Player.pickTranslator;
    $('p-quality').onActivate = function () {
        openMenu('Якість відео', Player.qualities.map(function (q) {
            return { label: q.label, prem: q.prem, q: q, active: q === Player.q };
        }), function (o) { Player.setQuality(o.q, video.currentTime || Player.pendingSeek); });
    };
    function barTime(ev) {
        var r = $('p-bar').getBoundingClientRect();
        return video.duration * Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    }
    $('p-bar').addEventListener('click', function (ev) {
        Player.cancelSeek();
        if (video.duration) video.currentTime = barTime(ev);
        ev.stopPropagation();
    });
    // Вказівник Magic Remote над смугою — прев'ю моменту під ним.
    $('p-bar').addEventListener('mousemove', function (ev) {
        if (!TOUCH && Player.active && Player.target === null && video.duration) Preview.show(barTime(ev), false);
    });
    $('p-bar').addEventListener('mouseleave', function () { if (Player.target === null) Preview.hide(); });
    // Клік будь-де по кадру — пауза або продовження. Кнопки й смуга прогресу мають власні дії.
    // На сенсорному екрані дотик до кадру паузу не ставить: він показує сховану панель або ховає
    // видиму. Пауза — кнопкою ▶/❚❚ на панелі або великою ▶ по центру, коли відео на паузі.
    var uiOffAtTouch = false;
    // Панель з'являється й ховається в кількох місцях — кнопку по центру оновлюємо за нею.
    if (TOUCH && window.MutationObserver) new MutationObserver(syncCenter).observe(ui, { attributes: true, attributeFilter: ['class'] });
    // Панель лежить поверх великої кнопки, тож дотик до неї визначаємо за координатами.
    function onCenter(ev) {
        var c = $('p-center');
        if (c.classList.contains('hidden')) return false;
        var r = c.getBoundingClientRect();
        return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    }
    $('player').addEventListener('touchstart', function () { uiOffAtTouch = ui.classList.contains('off'); byPointer = true; }, true);
    $('player').addEventListener('mousedown', function () { if (TOUCH) byPointer = true; }, true);
    $('player').addEventListener('click', function (ev) {
        var n = ev.target;
        if (!Player.active) return;
        while (n && n !== $('player')) {
            if (n.classList && n.classList.contains('focusable')) return;
            n = n.parentNode;
        }
        if (TOUCH) {
            if (onCenter(ev)) Player.toggle();
            else if (uiOffAtTouch) Player.showUI();
            else Player.hideUI();
            uiOffAtTouch = false;
            return;
        }
        Player.toggle();
    });
    $('player').addEventListener('mousemove', function () { if (Player.active && !TOUCH) Player.showUI(); });

    video.addEventListener('loadedmetadata', function () {
        if (Player.pendingSeek > 5 && Player.pendingSeek < video.duration - 20) video.currentTime = Player.pendingSeek;
        Player.pendingSeek = 0;
    });
    video.addEventListener('timeupdate', function () {
        if (!Player.active || !video.duration) return;
        var pct = (video.currentTime / video.duration * 100) + '%';
        $('p-fill').style.width = pct;
        $('p-knob').style.left = pct;
        $('p-cur').textContent = fmt(video.currentTime);
        $('p-dur').textContent = '−' + fmt(video.duration - video.currentTime);
        if (Date.now() - Player.lastSave > 10000) { Player.lastSave = Date.now(); Player.save(); }
    });
    video.addEventListener('waiting', function () { if (Player.active) spinner(true); });
    video.addEventListener('playing', function () { spinner(false); pmsg(''); });
    video.addEventListener('canplay', function () { spinner(false); });
    video.addEventListener('play', function () { setPlayIcon(); Player.showUI(); syncCenter(); });
    video.addEventListener('seeked', syncCenter);
    video.addEventListener('pause', function () { setPlayIcon(); ui.classList.remove('off'); clearTimeout(Player.uiTimer); syncCenter(); });
    video.addEventListener('error', function () {
        if (!Player.active || !video.getAttribute('src')) return;
        if (Player.urlIdx < Player.urls.length - 1) {
            Player.pendingSeek = Player.pendingSeek || video.currentTime || 0;
            Player.urlIdx++;
            Player.start();
        } else {
            spinner(false);
            pmsg('Не вдалося відтворити відео. Спробуйте іншу якість або озвучку.');
        }
    });
    video.addEventListener('ended', function () {
        if (!Player.active) return;
        Player.save();
        if (Player.neighbour(1)) Player.go(1); else closeLayer();
    });
    document.addEventListener('visibilitychange', function () {
        if (document.hidden && Player.active) { video.pause(); Player.save(); }
    });

    /* ================= клавіші пульта ================= */
    function back() {
        if (layers.length > 1) { closeLayer(); return; }
        if (Focus.cur && $('topbar').contains(Focus.cur)) {
            // «Назад» на верхній панелі закриває застосунок (лише на телевізорі, не в браузері на ПК).
            if (NATIVE) NATIVE.exit();
            else if (location.protocol === 'file:') window.close();
            return;
        }
        Focus.set(activeMenuItem());
    }

    document.addEventListener('keydown', function (ev) {
        var k = ev.keyCode, ae = document.activeElement;
        if (byPointer) { byPointer = false; syncCenter(); }
        if (ae && ae.tagName === 'INPUT') {
            if (k === 13) { ev.preventDefault(); ae.blur(); if (ae.onSubmit) ae.onSubmit(); }
            else if (k === 38 || k === 40) { ev.preventDefault(); ae.blur(); Focus.move(k === 38 ? 'up' : 'down'); }
            else if (k === 461 || k === 27) { ev.preventDefault(); ae.blur(); }
            return;
        }
        if (Player.active && top().el === $('player') && k !== 461 && k !== 27 && k !== 8 && Player.key(k)) {
            ev.preventDefault();
            return;
        }
        switch (k) {
            case 37: Focus.move('left'); break;
            case 38: Focus.move('up'); break;
            case 39: Focus.move('right'); break;
            case 40: Focus.move('down'); break;
            case 13: activate(Focus.cur); break;
            case 461: case 27: case 8: back(); break;
            default: return;
        }
        ev.preventDefault();
    });

    // Сенсорний екран: кнопки «Назад», а списки й діалоги закриваються дотиком поза вікном.
    function touchBack(ev) { ev.stopPropagation(); back(); }
    $('d-back').addEventListener('click', touchBack);
    $('p-back').addEventListener('click', touchBack);
    ['modal', 'dialog'].forEach(function (id) {
        $(id).addEventListener('click', function (ev) { if (TOUCH && ev.target === $(id)) touchBack(ev); });
    });

    /* ================= старт ================= */
    renderMenu();
    selectMenu(MENU[1]);
    Focus.set(menuNodes()[1]);
})();
