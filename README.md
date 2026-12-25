# Mysteryland

[![CI](https://github.com/hfanieng/mysteryland/actions/workflows/ci.yml/badge.svg)](https://github.com/hfanieng/mysteryland/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/Website-mysteryland.biz-0b7285)](https://mysteryland.biz)
[![License: MIT](https://img.shields.io/badge/Code-MIT-2f9e44.svg)](./LICENSE)

![Mysteryland – persönliches Konzertarchiv](./public/og/index.jpg)

Mysteryland ist ein öffentliches, quellenbasiertes Konzertarchiv mit persönlichen Erinnerungen seit 1979. Die Website verbindet strukturierte Eventdaten, Künstlerprofile, Tickets, Fotos, Setlists und Alben zu einer langfristig wartbaren digitalen Chronik.

Das Repository dokumentiert nicht nur das Ergebnis auf [mysteryland.biz](https://mysteryland.biz), sondern auch den technischen und redaktionellen Prozess dahinter: von den Metadaten in Apple Fotos über reproduzierbare Import- und Medienabläufe bis zur geprüften Veröffentlichung mit Astro und GitHub Actions.

## Was dieses Projekt auszeichnet

- **Strukturierte Inhalte:** Events und Künstler werden als typisierte MDX-Content-Collections gepflegt.
- **Nachvollziehbare Herkunft:** Foto- und Eventmetadaten werden aus einer definierten Quelle übernommen; unbekannte Angaben bleiben ausdrücklich `TBA`, statt geraten zu werden.
- **Konsistente Darstellung:** Ein zentraler Renderer erzeugt ein einheitliches Event-Gerüst mit Fakten, Galerie, Videos, Setlists, Alben und SEO-Daten.
- **Technisches SEO:** Canonical URLs, Open Graph, Twitter Cards, Sitemap und statusabhängige Event-JSON-LD-Daten werden zentral erzeugt.
- **Nachvollziehbarer Intake:** Genau ein strukturiertes GitHub Issue bildet den kanonischen Startpunkt für jedes Event und seine MDX-Datei.
- **Reproduzierbare Workflows:** Einzelne, kombinierbare Node.js-Skripte automatisieren Medienimport, Galeriepflege, OG-Bilder, Setlists, Alben und Social-Media-Entwürfe.
- **Qualität vor Deployment:** Astro-, TypeScript-, Test- und Build-Prüfungen laufen lokal und in der CI, bevor die Website veröffentlicht wird.

## Technischer Überblick

| Bereich | Umsetzung |
| --- | --- |
| Framework | Astro 7 mit Starlight und Preact |
| Inhalte | MDX Content Collections mit Schema-Validierung |
| Medien | Sharp, EXIF-Metadaten und lokale Bildbestände |
| SEO | Zentrale Metadaten, Event JSON-LD, Sitemap und Open Graph |
| Automatisierung | TypeScript-ES-Module unter Node.js 26 und GitHub Actions |
| Qualität | Astro Check, TypeScript, Node Test Runner und Produktions-Build |
| Betrieb | Verifiziertes SSH-Release-Deployment nach `main` |

## Lokale Dev-Ports

| Projekt | Port |
| --- | --- |
| Heiko | 4321 |
| Mysteryland | 4322 |
| Karriere-Cockpit | 4323 |
| TGE SDS/EPOS (`tge-sds-epos`) | 4324 |
| ProDJ Beats | 4325 |

Heikos interne Dev-Laufzeit verwendet zusätzlich 4331. Separate Test-/Preview-Ports
bleiben davon unabhängig. Bei belegtem Dev-Port bricht der Start ab; kein
automatisches Ausweichen auf den Port eines Schwesterprojekts. Bereits laufende
Server übernehmen die neue Zuordnung erst nach einem Neustart durch den Benutzer.

## Lokaler Einstieg

### Safari-Prüfung und Playwright-E2E

Den Dev-Server startet der Benutzer mit `npm run dev`. Playwright startet keinen
eigenen Server. Standardziel ist `http://localhost:4322`. Bei einer ausdrücklich abweichenden
Server-URL kann `PLAYWRIGHT_BASE_URL` das Ziel überschreiben.

```sh
# macOS / Linux: URL durch die Ausgabe des eigenen Dev-Servers ersetzen
npx playwright install webkit
export PLAYWRIGHT_BASE_URL=http://localhost:4322
npm run test:e2e:ui
```

```powershell
# Windows PowerShell
npx playwright install webkit
$env:PLAYWRIGHT_BASE_URL = 'http://localhost:4322'
npm run test:e2e:ui
```

Die sichtbare Prüfung erfolgt in Apple Safari auf macOS. Die geprüfte Seite bleibt
zur Übergabe in einem separaten Safari-Tab geöffnet.

Playwright verwendet sein eigenes WebKit mit dem Profil Desktop Safari. `test:e2e:ui` öffnet die
Playwright-Oberfläche, `test:e2e:debug` den Inspector mit sichtbarem WebKit.
`test:e2e` startet den automatisierten Lauf.
Die Tests laufen sequenziell; Fehlerartefakte liegen in `test-results/`, der Bericht
in `playwright-report/`. Beide Verzeichnisse sind vom Commit ausgeschlossen.

### Gemeinsame UI aus Compliance Tools

Für die gemeinsame GUI ist `compliance-tools/packages/ui` führend. Die Referenz für Listen mit Zeilenaktionen ist die [SDS-Übersicht](http://localhost:4331/sds) in `compliance-tools/apps/src/pages/sds/overview.astro`. Sie kombiniert `ListView` und `DataTable` mit einer ersten Spalte „Aktion“, die pro Datensatz die verfügbaren Aktionen über `RecordActions inline` bündelt.

Für den **Feldvergleich im Issue-Intake** ist der SDS-Workspace in `compliance-tools/apps/src/pages/sds/workspace.astro` die fachliche Referenz. Pro Prüffeld gehören Quelle und Ziel, erkannter Wert, bearbeitbarer Vorschlag und Umsetzung zusammen. Eine Übernahme aus dem GitHub-Bestand ändert den lokalen Entwurf. In der linken Aktionsspalte lassen sich geänderte Felder und einzelne Labeländerungen markieren. Der Haken im Tabellenfuß speichert die ausgewählten Änderungen und liest den GitHub-Stand zur Kontrolle erneut. Für die Korrektur von Datum oder Ort bindet „Zum Vergleich auswählen“ den Entwurf an das gewählte Issue.

Mysteryland verwendet das bereits aus dem früheren Heiko-Arbeitsbaum gepackte `@hfanieng/ui` 0.7.8.
Das Archiv `vendor/hfanieng-ui-0.7.8.tgz` enthält auch die beim Packen offenen
Änderungen an `EditDialog.astro` und `searchableSelect.ts`. Die Social-Werkstatt
verwendet die gemeinsamen Formular-, Button- und Fokusstile des Pakets.
Das Archiv und die Lockdatei gehören zusammen ins Repository; `npm ci` benötigt
nur die eingecheckten Paketdateien. Änderungen an gemeinsamen Komponenten erfolgen in
Compliance Tools. Mysteryland übernimmt sie über ein versioniertes Paket.

Die Eventüberschrift verwendet `StatusBadge`; neue Event-Inhalte können
`LinkButton` und `EmptyState` direkt aus dem Paket verwenden. `EventFacts` bleibt
die zentrale, fachliche Darstellung der Event-Metadaten. Starlight übernimmt
weiter Navigation und Inhaltsverzeichnis. `src/styles/token.css` bildet das
gemeinsame Farb-, Typografie- und Fokuskonzept auf das Mysteryland-Theme ab.
Die Starlight-Anpassungen liegen in `src/styles/custom.css`.

Vorausgesetzt werden Node.js 26 oder neuer und npm 11 oder neuer. Für den Foto-Workflow wird zusätzlich `exiftool` benötigt.

```bash
git clone https://github.com/hfanieng/mysteryland.git
cd mysteryland
npm ci
npm run dev
```

Der Entwicklungsserver ist anschließend standardmäßig unter `http://localhost:4322` erreichbar.

## Alle npm-Kommandos

Die folgende Übersicht umfasst alle Skripte aus [`package.json`](./package.json). Alle Kommandos werden im Repository-Hauptverzeichnis ausgeführt. `npm run` zeigt die aktuell verfügbaren Skripte; Argumente werden nach `--` übergeben.

### Entwicklung und Qualität

| Kommando | Zweck |
| --- | --- |
| `npm run dev` | Lokalen Entwicklungsserver starten |
| `npm run intern` | Übersicht der internen Werkzeuge in Safari öffnen |
| `npm run social` | Lokale Social-Werkstatt in Safari öffnen |
| `npm run bilder` | Lokalen Bildimport in Safari öffnen |
| `npm run build` | Produktionsversion nach `dist/` bauen |
| `npm run preview` | Den Produktions-Build lokal anzeigen |
| `npm run astro -- --help` | Astro-CLI und ihre Optionen anzeigen |
| `npm run check` | Astro-Komponenten und Content-Schemas prüfen |
| `npm run typecheck:ts` | TypeScript ohne Dateiausgabe prüfen |
| `npm run test` | Alle vorhandenen Node-Tests ausführen |
| `npm run test:seo` | SEO-Tests ausführen |
| `npm run prepush` | Vor dem Push lokal Astro, TypeScript und Tests prüfen |
| `npm run verify` | Astro, TypeScript, Tests und Produktions-Build nacheinander prüfen |
| `npm run postinstall` | Dependency-Patches anwenden; läuft auch automatisch nach der Installation |

### Events, Bilder und Künstler

`YYYY-MM-DD` steht für das Eventdatum, `ASIN` für die Amazon-Albumkennung.

| Kommando | Zweck |
| --- | --- |
| `npm run event` | Interaktiven Assistenten für den vollständigen Event-Workflow starten |
| `npm run event:media` | Neue Bilder aus `src/content/gallery/inbox/` in die datierten Galerieordner importieren |
| `npm run event:gallery -- YYYY-MM-DD` | Bilder in die Galerie einer bestehenden Event-MDX übernehmen; Vorschau mit `--dry-run` |
| `npm run event:og -- YYYY-MM-DD` | Open-Graph-Bild für ein Event erzeugen |
| `npm run event:seo` | Event-SEO-Metadaten prüfen; Änderungen mit `npm run event:seo -- --write` anwenden |
| `npm run event:setlist -- YYYY-MM-DD` | Setlist ergänzen; eine konkrete Quelle kann mit `--url URL` angegeben werden |
| `npm run event:album -- YYYY-MM-DD ASIN` | Album einschließlich lokalem Cover ergänzen |
| `npm run event:covers` | Vorhandene externe Amazon-Cover lokalisieren und die Verweise aktualisieren |
| `npm run event:outbox -- YYYY-MM-DD` | Event-Outbox für die weitere Verarbeitung vorbereiten |
| `npm run event:social -- YYYY-MM-DD` | Plattformspezifische Social-Media-Texte und Bilder erzeugen |

Die [lokale Social-Werkstatt](docs/01-scripts/social-workspace.md) unter
`http://localhost:4322/__social/` unterstützt getrennte Ankündigungen und Rückblicke,
Medienvorschau, Kuration, Freigabe und die Übergabe an Safari. Sie ist ausschließlich
im Dev-Server verfügbar; ihre lokalen Daten werden nicht mit mysteryland.biz veröffentlicht.

### Betrieb und GitHub

| Kommando | Zweck |
| --- | --- |
| `npm run deploy:ssh` | SSH-Release-Deployment mit konfiguriertem Ziel und Zugang ausführen |

Die granularen `event:*`-Kommandos bleiben bewusst erhalten. Sie können direkt, aus dem Assistenten oder später aus weiteren Automationen aufgerufen werden.

## Event-Workflow

Apple Fotos ist die fachliche Quelle für Bildtitel, Beschreibungen und Schlagwörter. Exportierte Dateien werden lokal verarbeitet; die Skripte verändern jeweils nur ihren klar abgegrenzten Bereich.

```text
Event-Issue ──► Event-MDX ─────────────────────┐
                                              │
Apple Fotos ──► Galerie-Inbox ──► Medienimport ┤
                                              │
                                              ├─► Galerie synchronisieren
                                              ├─► Open-Graph-Bild erzeugen
                                              ├─► Setlists und Alben ergänzen
                                              ├─► Social-Entwürfe vorbereiten
                                              └─► prüfen, bauen, veröffentlichen
```

Nach einer Einladung öffnet `npm run issue` im laufenden Dev-Server die interne Erfassung in Safari. Ziehe ein Plakat oder Ticket aus Apple Fotos auf die Seite. ExifTool liest die eingebetteten Metadaten lokal. Bei einem zugeordneten Fotos-Objekt ergänzt die Seite Beschreibung, Titel, Schlagwörter und Datum aus der Mediathek. Dafür benötigt der laufende Dev-Server unter macOS Automationszugriff auf Fotos. Unter „Metadaten der Vorlage“ kannst du die Angaben vor der Issue-Erstellung prüfen. Prüfe die Vorschläge und die durchsuchbaren GitHub-Auswahlfelder. „Event-Issue erstellen“ legt das Issue über die angemeldete GitHub CLI an. Als Quelle wird der Dateiname übernommen.

Ein neues Event beginnt im strukturierten [Event-Issue-Formular](https://github.com/hfanieng/mysteryland/issues/new?template=02-neues-event.yml). Dabei gilt verbindlich: ein Issue entspricht genau einem Event. Nach Anlage der Event-MDX unterstützt der lokale Assistent die nachgelagerten Medien- und Veröffentlichungsschritte:

```bash
npm run event
```

Der Assistent fragt notwendige Parameter ab, validiert Eingaben und zeigt das konkrete npm-Kommando vor der Ausführung. Schreibende Optionen wie `--write` müssen ausdrücklich bestätigt werden.

Eine vollständige Beschreibung der einzelnen Schritte und der erwarteten Event-Metadaten steht in der [Workflow-Dokumentation](./docs/01-scripts/README.md).

### Neue Bilder aus der Inbox importieren

Exportierte JPG/JPEG-, PNG- oder WebP-Dateien werden in [`src/content/gallery/inbox/`](./src/content/gallery/inbox/) abgelegt. Für den Import muss `exiftool` verfügbar sein.

Im laufenden lokalen Dev-Server öffnet der [Bildimport](http://localhost:4322/__media-import/) die Inbox mit Bildvorschauen, Zielpfaden und Hinweisen zu Konflikten. Wähle das Event anhand des Zieldatums und markiere einzelne Bilder. Erst nach Bestätigung werden die ausgewählten, konfliktfreien Dateien verschoben. Datumsordner ohne bestehende Eventseite sind gesondert gekennzeichnet. Bei einem Wechsel des Events oder einer Aktualisierung wird die Auswahl zurückgesetzt. Der Bildimport ist nur auf localhost verfügbar.

Bei belegten Zielen vergleiche die Vorschaubilder unter „Zielkonflikte auflösen“. Standardmäßig bleiben alle betroffenen Dateien in der Inbox. „Davor einfügen“ und „Danach einfügen“ verwenden freie Sekunden im Dateinamen, ohne EXIF-Daten zu ändern. Zum Ersetzen das passende Bestandsbild anhand von Vorschau und Dateiname auswählen. Bei gleicher Aufnahmezeit werden auch zeitlich verschobene Bilder desselben Formats angeboten. Die Auswahl ist pro Inbox-Bild separat und wird vor dem Schreiben erneut geprüft. Prüfe die Reihenfolge und bestätige den Konfliktimport separat. Geänderte Originale werden unter `.backups/media-import/` gesichert. Beim Verschieben eines vorhandenen Motivs folgen dessen MDX-Pfad und die gleichnamige Markdown-Datei. Neue Galerieeinträge benötigen anschließend den Galerieabgleich.

Alternativ im Repository-Hauptverzeichnis ausführen:

```bash
npm run event:media
```

Das Kommando verarbeitet die gesamte Inbox und **verschiebt** die Bilder nach `src/content/gallery/YYYY/MM/DD/`. Datum und Uhrzeit stammen bevorzugt aus einem passenden Dateinamen, danach aus den EXIF-Erstellungsdaten und ersatzweise aus dem Bildtitel. Die Zieldateien heißen `YYYY-MM-DD_HH-MM-SS.ext`; `.jpeg` wird zu `.jpg` normalisiert. Vorhandene Zieldateien werden nicht überschrieben. Dateien ohne ermittelbares Datum oder mit Zielkonflikten bleiben in der Inbox; der Lauf meldet dann einen Fehler, auch wenn andere Bilder bereits importiert wurden.

Für eine bestehende Eventseite im Bildimport „Galerieabgleich prüfen“ öffnen. Auch bei leerer Inbox lässt sich das Event über die Suche auswählen. Reihenfolge, Bildbeschreibungen, Fotocredits und die geplanten MDX-Änderungen prüfen. Nur „Galerie übernehmen“ schreibt die lokale Eventdatei. Bei zwischenzeitlichen Änderungen die Vorschau erneut öffnen. Anschließend über „Lokale Eventseite öffnen“ das Ergebnis prüfen.

### Website veröffentlichen

Im Bildimport unter „Website veröffentlichen“ nach dem Galerieabgleich `npm run verify` starten. Das Terminal des Dev-Servers zeigt die Ausgabe. Die Prüfung umfasst das gesamte Projekt. Änderungen an den geprüften Quellen können eine erneute Prüfung erfordern. Commit, Push und Release bleiben im bisherigen Ablauf.

„Deployment abrufen“ liest den letzten Push- oder manuell gestarteten CI-Lauf auf `main` und den Produktionsjob über die GitHub CLI. Die GUI vergleicht die Event-MDX und die Galeriebilder mit dem ausgelieferten Commit. Bei Übereinstimmung die öffentliche Galerie öffnen und Bilder sowie Reihenfolge selbst kontrollieren. Die manuelle Bestätigung erfordert eine erfolgreiche lokale Prüfung und gilt nur für den geprüften Eventstand und Deployment-Lauf. Nach einem Neustart den Deployment-Status erneut abrufen. Prüfstand und Bestätigung liegen lokal unter `.local/website/`. Die GUI löst weder Push noch Deployment aus.

### Galerieabgleich per CLI

Alternativ per CLI, hier für OMD am 1. September 2026:

```bash
npm run event:gallery -- 2026-09-01 --dry-run
npm run event:gallery -- 2026-09-01
npm run verify
```

Die Galerie-Synchronisation ergänzt Bild-Imports und den `<Gallery>`-Block der Event-MDX. Danach die neuen Bildbeschreibungen prüfen und die Seite mit `npm run dev` ansehen. Weitere Details stehen unter [Bilder importieren](./docs/01-scripts/README.md#1-bilder-importieren).

## Repository-Struktur

```text
.
├── .github/                 # CI, Deployment, Issue- und PR-Vorlagen
├── docs/                    # Prozess- und Automatisierungsdokumentation
├── public/                  # Statische und abgeleitete öffentliche Assets
├── scripts/deploy/          # Deployment-Werkzeuge
├── scripts/dev/             # Lokale Entwicklungswerkzeuge
├── scripts/event/           # Event-Kommandos und Importe
├── scripts/lib/             # Gemeinsame Datei- und Exportfunktionen
├── scripts/social/          # Lokaler Social Workspace
├── src/components/          # Wiederverwendbare Astro-Komponenten
├── src/content/docs/events/ # Kanonische Event-MDX-Dateien
├── src/content/docs/artists/# Generierte und gepflegte Künstlerprofile
├── src/content/gallery/     # Lokaler, ereignisbezogener Bildbestand
└── src/lib/                 # Gemeinsame Fachlogik für Website und Skripte
```

Die Sidebar übernimmt beim Start von Astro alle vierstelligen Jahresordner mit Eventseiten. Das aktuelle Jahr ist nach Berliner Zeit aufgeklappt. Kommt im laufenden Entwicklungsbetrieb ein neues Jahr hinzu, den Dev-Server neu starten.

Die Startseite ermittelt den letzten geplanten Termin und den Konzertslider aus derselben Auswahl. Zeitraum, Eventzahl, geplante Termine, Städte, kostenlose Eintritte und Preissumme kommen aus den Eventdaten. Für die Summe zählen bei geplanten Terminen nur bestätigte Ticketkäufe. Die persönliche Chronologie sowie die Anzahl der Acts und Veranstaltungsorte bleiben redaktionell gepflegt.

## Qualität und Veröffentlichung

Vor dem Push lokal `npm run prepush` ausführen. Der Befehl prüft Astro und Content-Schemas, TypeScript und die automatisierten Tests. Nach erfolgreicher Prüfung die vorgesehenen Änderungen committen und `main` mit `git push origin main` veröffentlichen. Für einen zusätzlichen lokalen Produktionsbuild steht `npm run verify` zur Verfügung.

Der [CI/CD-Workflow](./.github/workflows/ci.yml) führt `npm run build` aus. Ein erfolgreicher Lauf auf `main` übergibt `dist/` als commitgebundenes Artefakt an den Deployment-Job. Dieser übernimmt auch `.htaccess` und veröffentlicht genau diesen Build per SSH. Das Artefakt bleibt drei Tage verfügbar. Ein manueller Start erfolgt über den Workflow **CI** auf `main`. Zum Wiederholen eines fehlgeschlagenen Deployments genügt innerhalb dieser Frist „Re-run failed jobs“.

Astros Bild-Cache (`node_modules/.astro/assets`) wird nach `npm ci` wiederhergestellt und nach erfolgreichem Lauf gespeichert. Unveränderte Bildvarianten werden wiederverwendet; neue Bilder oder andere Transformationsoptionen erzeugen neue Varianten. Änderungen an Lockfile oder Astro-Konfiguration beginnen einen neuen Cache. PRs können den Cache von `main` lesen; ihr eigener Cache wird nicht für Veröffentlichungen auf `main` verwendet. Beim ersten Lauf, nach Cache-Verdrängung oder einer solchen Änderung ist daher ein vollständiger Bilddurchlauf zu erwarten. Die unterschiedlichen Größen für Vorschaubilder und Lightbox bleiben erhalten.

Die [GitHub-Dokumentation zu Cache-Grenzen](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache) beschreibt diese Trennung. Die Artefaktübergabe verwendet [upload-artifact](https://github.com/actions/upload-artifact) und [download-artifact](https://github.com/actions/download-artifact).

## Planung und Beiträge

Arbeit wird über strukturierte GitHub Issues, präfixierte Steuerungslabels und Pull Requests nachvollziehbar gemacht. Die kanonische Labeldefinition liegt im Repository und kann idempotent synchronisiert werden. Das vorgesehene Zusammenspiel von Labels, GitHub Projects und künftigen Actions ist in der [GitHub-Planungsdokumentation](./docs/01-scripts/github-planning.md) beschrieben.

Fehlerberichte und konkrete Verbesserungsvorschläge sind als [GitHub Issue](https://github.com/hfanieng/mysteryland/issues/new/choose) willkommen. Für Pull Requests gilt ebenfalls die lokale Prüfung mit `npm run prepush`.

## Lizenz und Inhalte

Der Quellcode steht unter der [MIT-Lizenz](./LICENSE). Fotos, Texte, Tickets, Marken und sonstige redaktionelle Inhalte können eigenen Rechten oder Rechten Dritter unterliegen; die MIT-Lizenz erteilt dafür keine zusätzliche Nutzungserlaubnis.
