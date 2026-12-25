# VolleyScout — серверное развёртывание

Выпускаемая сборка — **`scout-beta/rebuild`** (PWA, сборка `2026-12-26-p7.0-r1`) и **`scout-beta/server/server.cjs`** (API облачных копий). Остальные каталоги `scout-beta/*` — ранние прототипы, они не разворачиваются. Telegram-бот (корень репозитория) этим комплектом не затрагивается.

## Варианты

| Вариант | Что работает | Когда выбирать |
|---|---|---|
| Только статика (любой HTTPS-хостинг) | Весь LIVE-ввод, статистика, отчёты, видео, DVW, локальный архив, офлайн-PWA | Один статистик, одно устройство, без облака |
| Node + nginx (systemd) | Плюс облачные копии матчей и аккаунты | Клуб, несколько устройств и тренеров |
| Docker Compose + nginx | То же, в контейнере | Если сервер уже на Docker |

Для статики достаточно выложить файлы из `scout-beta/rebuild`: `index.html`, `manifest.webmanifest`, `icon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `review-demo.mp4`, `review-demo.webm`, все `sw*.js` (старые воркеры нужны, чтобы ранее установленные копии обновились). Заголовок `Cache-Control: no-cache` для `index.html` и `sw*.js` обязателен. **`raw.githack.com` и подобные прокси для боевой работы не использовать.**

## Node + nginx (рекомендуется)

1. Node.js 22.13+ (`node --version`). Пользователь без прав: `useradd --system --home /opt/volleyscout volleyscout`.
2. Код: `git clone … /opt/volleyscout && cd /opt/volleyscout && git checkout <релизный тег>`.
3. Unit-файл: `cp scout-beta/deploy/volleyscout.service /etc/systemd/system/`, в нём указать `SCOUT_PUBLIC_ORIGIN=https://<ваш домен>` (точно, без завершающего `/`).
4. nginx: `cp scout-beta/deploy/volleyscout-proxy.conf /etc/nginx/snippets/`, `cp scout-beta/deploy/nginx-volleyscout.conf /etc/nginx/sites-available/volleyscout`, заменить `scout.example.ru`, выпустить сертификат (`certbot --nginx -d …`), `ln -s /etc/nginx/sites-available/volleyscout /etc/nginx/sites-enabled/volleyscout && nginx -t && systemctl reload nginx`.
5. Запуск: `systemctl daemon-reload && systemctl enable --now volleyscout`, проверка: `curl -s https://<домен>/api/health` → `{"ok":true}`.
6. Аккаунты (пароль вводится в стандартный ввод, не в аргументы):
   ```sh
   cd /opt/volleyscout
   sudo -u volleyscout env SCOUT_DB=/var/lib/volleyscout/scout.sqlite node scout-beta/server/server.cjs create-user andrey
   ```
   Остальные команды: `list-users`, `reset-password <login>` (пароль из stdin; все сессии пользователя закрываются), `disable-user <login>`, `enable-user <login>`, `revoke-sessions <login>`, `backup <файл>`.
7. Резервные копии: сначала `install -d -o volleyscout -g volleyscout -m 0700 /var/backups/volleyscout` от root; затем настроить cron для выполнения `/opt/volleyscout/scout-beta/deploy/backup.sh` от пользователя `volleyscout` (пример в файле). Восстановление: остановить сервис, заменить `scout.sqlite` копией, удалить `scout.sqlite-wal` и `scout.sqlite-shm`, запустить.

`SCOUT_TRUST_PROXY=1` включает учёт адреса клиента из `X-Forwarded-For` только для запросов, пришедших от локального прокси. Без него все пользователи за nginx делили бы один лимит попыток входа. Дополнительно действует блокировка логина после 10 неудачных попыток на 15 минут.

## Docker Compose

```sh
docker compose -f scout-beta/deploy/docker-compose.yml up -d --build
docker compose -f scout-beta/deploy/docker-compose.yml exec -T volleyscout node scout-beta/server/server.cjs create-user andrey < password.txt
```
Порт публикуется только на `127.0.0.1:8787`; TLS и лимиты — в nginx хоста (тот же конфиг). `SCOUT_PROXY_ADDRESSES` должен содержать адрес шлюза Docker-сети, который видит контейнер.

## Приёмка развёртывания (выполнить на сервере — в этой ветке не проверено)

| № | Проверка | Ожидаемый результат |
|---|---|---|
| D1 | `curl -I https://<домен>/` | 200, `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY` |
| D2 | `curl https://<домен>/api/health` | `{"ok":true}` |
| D3 | `curl -o /dev/null -w '%{http_code}' https://<домен>/server.cjs` и `/.env` | 404 |
| D4 | Вход с неверным паролем 11 раз подряд | после 10-й попытки — «Слишком много попыток» для этого логина; другой пользователь входит |
| D5 | Смена пароля в «Библиотека → Облачные копии → Аккаунт и безопасность» | на втором устройстве — «Войдите в аккаунт заново» |
| D6 | `reset-password`, `disable-user`, `enable-user` | вход по новому паролю; отключённый пользователь не входит |
| D7 | Перезапуск сервиса и сервера | облачные копии и сессии (до 12 ч) сохраняются |
| D8 | Резервная копия и восстановление на чистую машину | список матчей и ревизии совпадают |
| D9 | Установка PWA на iPhone/iPad и Android с этого домена, затем режим полёта | приложение открывается, матч ведётся и сохраняется офлайн |
| D10 | Обновление сборки на сервере | установленная PWA получает новую сборку после перезапуска без потери матча |
