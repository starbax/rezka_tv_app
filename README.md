# Rezka TV для LG

Неофіційний клієнт сайту HDrezka для телевізорів LG на webOS. Інтерфейс у стилі Apple TV, керування пультом.

![Головна](docs/screenshots/home.jpg)

| Каталог | Сторінка серіалу | Пошук |
|---|---|---|
| ![Каталог фільмів](docs/screenshots/catalog.jpg) | ![Сторінка серіалу](docs/screenshots/title.jpg) | ![Пошук](docs/screenshots/search.jpg) |

Інші версії, кожна у своїй гілці з інструкцією встановлення:

- Samsung (Tizen) — гілка [`samsung_tv`](https://github.com/starbax/rezka_tv_app/tree/samsung_tv).
- Android TV, Google TV і Android-планшети — гілка [`android`](https://github.com/starbax/rezka_tv_app/tree/android).
- iPad — гілка [`ios`](https://github.com/starbax/rezka_tv_app/tree/ios).

> Застосунок не містить і не розповсюджує відео. Він лише показує сторінки сайту в зручному для телевізора вигляді.
> Проєкт не пов'язаний з власниками сайту. Користуйтеся ним відповідно до законів своєї країни.

## Можливості

- Головна: вітрина, «Продовжити перегляд», полиці «Зараз дивляться», «Нові надходження», «Популярні».
- Каталог фільмів, серіалів, мультфільмів і аніме з фільтрами та нескінченною прокруткою.
- Пошук з клавіатури телевізора, від 3 символів.
- Рейтинг IMDb на картках. На сторінці фільму є тривалість і час, коли фільм закінчиться.
- Вибір озвучки, сезону й серії. Переглянуті серії позначаються ✓.
- Плеєр з перемоткою, мініатюрами кадрів під час перемотки та вибором якості.
- Продовження з місця, де зупинились.
- Вхід в акаунт: після нього стають доступні преміум-озвучки й висока якість.
- Зміна дзеркала сайту без втрати входу. Запити йдуть через DNS-over-HTTPS, тож DNS-блокування провайдера не заважає.

## Структура

| Шлях | Що це |
|---|---|
| `app/` | сам застосунок: HTML, CSS, JS, без збірки |
| `app/js/rezka.js` | парсер сайту. Якщо сайт змінить верстку, правити тут |
| `app/js/net.js` | мережа, cookies, налаштування |
| `app/js/app.js` | інтерфейс, навігація пультом, плеєр |
| `service/` | фоновий сервіс телевізора (Node.js): робить HTTP-запити замість сторінки |
| `tools/` | збирання й встановлення з Mac/Linux: лише `python3` і `ssh` |
| `*.ps1` | те саме для Windows через ares-cli |

Навіщо сервіс: сайт показує перевірку «не бот» усім клієнтам із браузерним User-Agent,
а сторінка застосунку не може його змінити. Сервіс представляється окремим клієнтом
і сам передає cookies входу.

Телевізор працює на Chrome 79, тому код написаний на ES5: без стрілкових функцій, `let`/`const`,
CSS grid і `gap` у flex.

## Підготовка телевізора

1. Встановіть з LG Content Store застосунок **Developer Mode**.
2. Увійдіть у нього обліковим записом розробника LG. Реєстрація безкоштовна на webostv.developer.lge.com.
3. Увімкніть **Dev Mode Status** і **Key Server**. Телевізор перезавантажиться.
4. Запам'ятайте IP і Passphrase з екрана Developer Mode.

Сеанс розробника діє обмежений час. Подовжуйте його кнопкою **Extend** у Developer Mode,
інакше встановлені застосунки зникнуть.

## Встановлення через webOS Dev Manager

Найпростіший спосіб, без командного рядка. Комп'ютер і телевізор мають бути в одній мережі.

1. Підготуйте телевізор, як описано вище: Developer Mode і Key Server увімкнені.
2. Завантажте [**RezkaTV-lg.ipk**](https://github.com/starbax/rezka_tv_app/releases/download/lg-v1.0.1/RezkaTV-lg.ipk)
   з [релізу](https://github.com/starbax/rezka_tv_app/releases/tag/lg-v1.0.1).
3. Встановіть [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases). Є версії для Windows, macOS і Linux.
4. Запустіть його й додайте телевізор: вкажіть IP і Passphrase з екрана Developer Mode.
   Ключ доступу Dev Manager забере з телевізора сам через Key Server.
5. Відкрийте розділ застосунків, натисніть встановлення з файлу й виберіть `RezkaTV-lg.ipk`.
6. **Rezka TV** з'явиться в списку застосунків телевізора.

Щоб оновити застосунок, встановіть `.ipk` з нового релізу так само.

## Встановлення з Mac або Linux (скриптом)

```sh
cp tools/tv.local.example tools/tv.local       # і вкажіть у ньому IP телевізора
curl -o ~/.ssh/tv_webos http://<IP>:9991/webos_rsa && chmod 600 ~/.ssh/tv_webos   # ключ, один раз
ssh-add -t 2h ~/.ssh/tv_webos                  # спитає Passphrase; ключ діє 2 години
tools/tv.sh install                            # зібрати, встановити й запустити
```

Інші команди: `tools/tv.sh build` (лише зібрати `.ipk` у `dist/`), `tools/tv.sh launch`.

## Встановлення з Windows (скриптом)

Потрібні [Node.js](https://nodejs.org/) і `npm install -g @webos-tools/cli`. Далі:

```powershell
powershell -ExecutionPolicy Bypass -File install-to-tv.ps1 -Ip <IP>
```

Перший запуск додасть телевізор і спитає Passphrase. Наступні запуски працюють без `-Ip`.

## Перевірка на комп'ютері

Локальний сервер роздає `app/` і робить запити до сайту замість сервісу телевізора.

```sh
python3 tools/dev_server.py                                  # Mac/Linux → http://localhost:8765/
powershell -ExecutionPolicy Bypass -File dev-server.ps1      # Windows  → http://localhost:8765/
```

Клавіші: стрілки, Enter, Esc або Backspace для «Назад».

## Налагодження на телевізорі

Коли застосунок запущено в режимі розробника, його сторінка доступна інспектору на `http://<IP>:9998`.

```sh
python3 tools/cdp.py rezkatv eval 'localStorage.getItem("rz_domain")'   # виконати JS
python3 tools/cdp.py rezkatv keys 40,40,13                              # ↓ ↓ OK (461 — «Назад»)
python3 tools/cdp.py rezkatv shot screen.jpg                            # знімок екрана
```

Відео на знімках чорне, бо телевізор малює його окремим апаратним шаром.

## Керування

- Стрілки, OK, «Назад». Вказівник Magic Remote теж працює.
- У плеєрі: ←/→ перемотують (при утриманні крок зростає), OK ставить на паузу,
  ↓ відкриває кнопки (серії, озвучка, якість), «Назад» виходить і зберігає позицію.
