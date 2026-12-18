# @expim/api

Hono на Node.js, PostgreSQL 19, SQL-схема и инструменты обслуживания EXPIM. Зависит только от `@expim/contract` и собственного кода.

Из корня репозитория `npm run demo` одной командой поднимает базу, собирает web и запускает API. Для работы только с API:

```sh
npm install
npm run db:up    # PostgreSQL 19 в Docker и apps/api/.env
npm start        # http://127.0.0.1:3000
npm run check
npm test         # нужны TEST_DATABASE_URL и TEST_PG_CONTAINER; корневой npm test поднимает кластер
```

Скрипты `npm run db:down`, `db:verify`, `db:backup`, `db:rebuild` работают со своим `compose.yaml` и `.env` приложения. Если есть сборка `apps/web/dist/browser`, сервер отдаёт её на том же адресе; путь задаёт `EXPIM_STATIC_ROOT`. Без сборки API запускается один. `EXPIM_WEB_ORIGIN` разрешает запросы браузера с указанного другого Origin; без него CORS выключен.

При переносе каталога подключите контракт пакетом: `npm pack packages/contract` в монорепо или его версия из приватного реестра.
