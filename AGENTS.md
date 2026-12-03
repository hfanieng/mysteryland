# Zusammenarbeit

## Veröffentlichung

- Vor jedem Push auf `main` lokal `npm run prepush` ausführen. Nach erfolgreicher Prüfung baut und deployt GitHub Actions den gepushten Commit.

## Browser und E2E

- Keinen eigenen Dev-Server starten. Der Benutzer startet Mysteryland selbst; seine angezeigte URL verwenden und keinen Server aus einem Schwester-Repo übernehmen.
- E2E mit Playwright gegen `http://localhost:4322` ausführen; `PLAYWRIGHT_BASE_URL` kann eine ausdrücklich abweichende URL vorgeben. Die Konfiguration startet bewusst keinen Webserver.
- Sichtbare Prüfung in Apple Safari auf macOS durchführen und die Website zur Übergabe in einem separaten Safari-Tab geöffnet lassen.
- Playwright-Tests sequenziell mit WebKit ausführen. `npm run test:e2e:ui` und `npm run test:e2e:debug` verwenden das Playwright-eigene WebKit.
