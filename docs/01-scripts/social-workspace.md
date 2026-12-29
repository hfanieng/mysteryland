# Lokale Social-Werkstatt

Im vom Benutzer gestarteten Mysteryland-Dev-Server: <http://localhost:4322/__social/> oder <http://127.0.0.1:4322/__social/>. Kein zusätzlicher Server nötig. Nach dem ersten Einbau der Vite-Konfiguration muss ein bereits laufender Dev-Server gegebenenfalls vom Benutzer neu gestartet werden.

Im [Bildimport](http://localhost:4322/__media-import/) schaltet die bestätigte Live-Galerie die Ankündigung frei. Beim Wiedereinstieg „Deployment abrufen“ wählen, um die gespeicherte Bestätigung am aktuellen Stand zu prüfen. Der Link öffnet die Werkstatt für dasselbe Event in „Vor dem Event · Ankündigung“. Bei neuen Entwürfen haben vorhandene Bildvorgaben Vorrang. Sonst sind als Plakat oder Poster beschriftete Motive vorgeschlagen. Auswahl und öffentlichen Link vor dem Erzeugen prüfen. Gespeicherte Entwürfe öffnen direkt. Beim Zurückwechseln in den Bildimport aktualisiert sich der gespeicherte Stand je Kanal.

### Rückblick nach dem Konzert

1. Im Bildimport die Galerie abgleichen, die Website prüfen und die Live-Galerie bestätigen. Unter **Social-Media-Rückblick** den Rückblick oder direkt die Instagram-Story öffnen. Die Werkstatt übernimmt Event und Phase „Nach dem Event“. Texte, Freigaben und Belege der Ankündigung bleiben getrennt.
2. Eigene Eindrücke ergänzen und ein bis zehn Bilder auswählen. „Letzter Import“ kennzeichnet noch vorhandene Fotos mit dem Schlagwort „Foto“ aus dem letzten erfolgreichen Import für dieses Event. Der Browser merkt sich die endgültigen Dateinamen lokal. Ohne Vorschlag die Bilder selbst auswählen. „Importauswahl wiederherstellen“ setzt nur die Bildauswahl zurück.
3. Für eine neue Instagram-Story vor dem Erzeugen der Beiträge **Auswahl für neue Story verwenden** wählen. Die Reihenfolge folgt der Galerie. Jedes Bild einzeln beschriften und die Story separat speichern. Sobald die Story bearbeitet wurde oder ein gespeicherter Story-Entwurf vorliegt, ist die Übernahme ausgeblendet.
4. Beiträge erzeugen, je Kanal prüfen und separat freigeben. Beim Zurückwechseln zeigt der Bildimport den Stand der Beiträge und der lokalen Rückblick-Story. Ein vorhandener Entwurf hat Vorrang. Die Werkstatt veröffentlicht nichts automatisch.

### Beiträge bearbeiten

1. Event und Phase auswählen: Ankündigung vor dem Event oder Rückblick danach.
2. Eigene Texte, bis zu fünf Hashtags und Galeriebilder auswählen. Vorhandene Social-Vorgaben dienen nur bei Ankündigungen als Ausgangspunkt; Rückblicke beginnen ohne übernommene Ankündigung.
3. Medien und Texte erzeugen. Die Werkstatt verwendet den bestehenden `event:social`-Generator mit den Formaten für Facebook, Instagram und WhatsApp.
4. Je Plattform den vollständigen Text und das Zielprofil kuratieren und speichern. Sichtbarkeit/Empfängerkreis ist optional: leer bedeutet, die bestehende Plattform-Einstellung zu verwenden. Bilder anklicken, um sie herunterzuladen.
5. Den gespeicherten Stand ausdrücklich freigeben. Änderungen am Text oder Ziel heben die Freigabe auf. Die Freigabe enthält auch Prüfsummen der Medien.
6. Text kopieren, Plattform in Safari öffnen und dort den Beitrag mit den freigegebenen Medien und dem festgelegten Publikum vorbereiten. Die Werkstatt klickt nicht automatisch auf „Veröffentlichen“. Bei Agent-Unterstützung gilt weiterhin die ausdrückliche Freigabe des konkreten Beitrags vor dem finalen Klick. Safari-/Playwright-Unterstützung erfolgt separat im bestehenden Browserablauf; keine Zugangsdaten in der Werkstatt speichern.
7. Nach tatsächlicher Veröffentlichung den Beitragslink hinterlegen. Für einen WhatsApp-Status ohne dauerhaften Link eine eindeutige Bestätigung mit Ziel/Empfängerkreis hinterlegen. Das ist eine manuelle Dokumentation, kein automatischer Plattformnachweis.

„Neue Beitragsrunde“ archiviert den bisherigen Stand einschließlich Freigaben und Veröffentlichungsbelegen. Danach können andere Medien und Texte erzeugt werden. Bestehende Bildpakete bleiben erhalten. Veröffentlichte Einzelbeiträge sind unveränderlich; die andere Phase bleibt unabhängig.

## Wiederkehrendes Instagram-Format „Mysteryland Throwback“

In der [Social-Werkstatt](http://localhost:4322/__social/) **Nach dem Event · Rückblick → Instagram-Format → Mysteryland Throwback · 5 Karten** wählen. Als Muster dient das Broilers-Konzert vom 23.12.2022. Alle fünf JPEGs haben 1080 × 1350 Pixel, einen dunklen Hintergrund, rote Akzente, die Marke MYSTERYLAND, das Eventdatum, die laufende Nummer und die Domain. Jede Karte hat einen eigenen Titel, Untertitel und Fußtext.

| Karte | Inhalt | Beispiel aus Düsseldorf |
| --- | --- | --- |
| 01 | Künstler, Ort, Jahr aus dem Eventdatum und frei gewählter Anlass | Broilers · Santa’s Action Club |
| 02 | Ticket oder erstes Erinnerungsstück | Mein Ticket · Einen Tag vor Heiligabend in Düsseldorf |
| 03 | Atmosphäre | Vor der Show · „Niemand wird zurückgelassen!“ |
| 04 | Persönlicher Moment | Ein Lied bleibt · Bei „Ihr da oben“ musste ich an euch denken. |
| 05 | Freier Abschluss mit Überschrift, Einleitung, zwei hervorgehobenen und zwei abschließenden Zeilen | Für euch · Was mir von diesem Abend bleibt |

Pro Bildkarte eine Datei in der gewünschten Reihenfolge wählen. Hoch- und Querformat werden vollständig eingepasst. Die letzte Karte kann eine Widmung enthalten. Persönliche Namen und Erinnerungen immer für das jeweilige Event formulieren. Das Datum bezieht sich auf das Konzert. Angaben wie „Heute vor vier Jahren“ vor der Veröffentlichung mit dem geplanten Tag abgleichen.

Den gemeinsamen Instagram-Text vollständig schreiben. Die Werkstatt ergänzt nur die separat eingegebenen Hashtags. Facebook und WhatsApp erhalten die drei gewählten Bilder in ihren bisherigen Formaten. Vor der Freigabe alle fünf Karten in der Vorschau prüfen. Die Kartentexte sind Teil der JPEGs. Für geänderte Karten nach der Erzeugung eine neue Beitragsrunde verwenden.

## Instagram-Story selbst gestalten

Beim Speichern merkt sich die Werkstatt die Prüfsumme jedes verwendeten Galeriebilds. Hat sich die Datei unter demselben Namen geändert, vergleiche die bisherige Story mit dem aktuellen Motiv. Wähle **Aktuelles Motiv übernehmen** oder ein anderes Bild. Erst das Speichern aktualisiert den Entwurf. Bei älteren Storys ohne Prüfsummen ist die Bestätigung einmalig nötig.

In der Social-Werkstatt Event und Phase wählen und **Instagram-Story · 1080 × 1920** öffnen. Mit `&story=1` im Eventlink öffnet sich der Bereich direkt. Pro Bild ein Galeriemotiv, einen kurzen Text und optional bis zu fünf Hashtags wählen. Über „Bild hinzufügen“ und „Nach oben“/„Nach unten“ bis zu zehn Bilder anordnen.

**Story speichern und JPEGs erzeugen** speichert den eigenen Story-Entwurf unter `.social/<Eventdatum>/story-<Phase>.json`. Vor dem Event und danach sind separate Storys möglich, auch bei bestehendem Feed. Die Vorschau zeigt nach dem Speichern die fertigen JPEGs. Änderungen vor dem Wechsel von Event oder Phase speichern. Die Bilder einzeln in Reihenfolge herunterladen und vor dem manuellen Teilen prüfen. Eingebettete Hashtags sind nicht anklickbar. Musik und interaktive Sticker bei Bedarf auf der Plattform ergänzen. Feed-Freigaben und bereits geteilte Storys bleiben unverändert.

## Instagram: Feed → Story → Highlight

„Konzerte“ und „Pflanzen“ sind Story-Highlights, keine Kategorien für Feed-Beiträge. Feed-Veröffentlichung, Story-Veröffentlichung und Highlight-Zuordnung sind drei getrennte Schritte. Eine Feed-Freigabe oder ein gespeicherter Feed-Link bestätigt weder eine Story noch ein Highlight. Threads ist ein weiteres, separat freizugebendes Veröffentlichungsziel.

Am 28.09.2026 in Chrome bei `@heikofanieng` geprüft: Das WebUI bietet für bestehende Highlights **Menü → Bearbeiten → Weiter → Stories** mit Auswahl aus dem Story-Archiv. Im Teilen-Dialog des Feed-Beitrags wird **„Zu deiner Story hinzufügen“ nicht angeboten**. Die Verfügbarkeit ist konto- und versionsabhängig; bei jeder Durchführung erneut prüfen. Highlight-Bearbeitung im Web bedeutet nicht, dass auch Beitrag-zu-Story im Web unterstützt wird.

1. Den veröffentlichten Feed-Beitrag öffnen, zum Beispiel [Thundermother](https://www.instagram.com/p/Dd2BZCeEXB9/).
2. Falls die Story-Option im Web fehlt: denselben Beitrag in der Instagram-App öffnen → Papierflieger/Teilen → „Zu deiner Story hinzufügen“. Die Beschriftung kann je App-Version abweichen.
3. Story gestalten und Publikum prüfen. Bei Agent-Unterstützung die konkrete Vorschau einschließlich Zielkonto und Publikum separat freigeben lassen; erst dann veröffentlichen. Der Feed-Beitrag bleibt erhalten.
4. Die veröffentlichte Story öffnen → „Highlight“ → „Konzerte“. Alternativ im Web das Profil öffnen → „Konzerte“ → Menü → „Bearbeiten“ → „Weiter“ → „Stories“ → gewünschte verfügbare Story auswählen → Änderung abschließen. Bestehende Auswahlen beibehalten. Für eine spätere Auswahl muss die Story im Story-Archiv verfügbar sein.
5. Sichtbare Story und Aufnahme in „Konzerte“ getrennt verifizieren. Nicht allein aus einem Klick auf Erfolg schließen.

Der Instagram-Bereich der lokalen Werkstatt zeigt diese Anleitung auch nach der Feed-Veröffentlichung. Die Werkstatt automatisiert weder mobile Aktionen noch Story-/Highlight-Veröffentlichungen. Der unveränderliche Feed-Beleg bleibt erhalten. Zusätzliche tatsächliche Nachweise können vorerst separat unter `.social/<Eventdatum>/instagram-followup.md` dokumentiert werden (Phase, Feed-Link, Zielkonto, Story-Freigabe/Publikum, Veröffentlichungszeit, Highlight-Name/Link und jeweiliger Prüfstand). Nicht durchgeführte Schritte ausdrücklich als offen kennzeichnen; keine Zugangsdaten speichern. Diese lokale Notiz wird nicht mit Git versioniert oder auf die Website ausgeliefert.

## Trennung von mysteryland.biz

- Die Werkstatt ist ein Vite-Plugin mit `apply: 'serve'` und ausschließlich `configureServer`; sie erzeugt keine Astro-Seite und keine Produktionsroute. Es gibt keine Links dazu auf der öffentlichen Website.
- HTTP-Zugriff ist auf Loopback-Adressen und localhost/127.0.0.1/::1 als Host beschränkt. Schreibzugriffe verlangen dieselbe Origin; kein CORS, kein Framing, keine externen Ressourcen.
- Entwürfe, Historie, Freigaben und Bildpakete liegen im ignorierten `.social/`. Der bestehende CLI-Export bleibt unter dem ebenfalls ignorierten `social-outbox/`. Event-MDX wird nicht verändert.
- `npm run build` prüft nach dem Astro-Build `dist/` auf lokale Routen, Verwaltungsoberfläche und Outbox-Verzeichnisse. Damit greift die Prüfung auch in CI/CD vor dem Upload des Artefakts.
- Die Grenze betrifft die veröffentlichte Website. Quellcode im GitHub-Repository ist davon unabhängig. Lokale Daten müssen bei einem Rechnerwechsel separat gesichert werden.

## Prüfung

`npm test` prüft Phasentrennung, Freigaben, konkurrierende Änderungen, Medienänderungen, lokale Zugriffsgrenzen und den Build-Check. `npm run test:e2e -- tests/e2e/social-workspace.spec.ts` prüft mit WebKit gegen den vorhandenen Dev-Server; Playwright startet keinen Server.
