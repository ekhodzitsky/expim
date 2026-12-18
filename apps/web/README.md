# @expim/web

Angular-интерфейс EXPIM. Зависит только от `@expim/contract`, Angular и собственного кода; к API обращается по HTTP.

```sh
npm install
npm start        # ng serve, http://127.0.0.1:4200
npm run build    # apps/web/dist/browser
npm run check
```

В рабочем каталоге репозитория эти команды делегируются из корня через npm workspaces. `npm start` проксирует `/api` на `127.0.0.1:3000`; цель меняют `EXPIM_API_ORIGIN` или `EXPIM_API_PORT`. Для сборки на отдельном адресе укажите API в `<meta name="expim-api-origin">` файла `index.html`; пустое значение означает относительный `/api`. Другой origin должен быть разрешён у API через `EXPIM_WEB_ORIGIN`.

При переносе каталога подключите контракт пакетом: `npm pack packages/contract` в монорепо или его версия из приватного реестра.
