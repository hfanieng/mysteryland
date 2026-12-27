# Event-Workflow

Jedes neue Event beginnt mit genau einem strukturierten GitHub Issue. Das Issue ist der kanonische Intake für die Event-MDX; die lokalen Skripte übernehmen anschließend klar abgegrenzte Medien- und Veröffentlichungsschritte.

## Event-Issue als Einstieg

Das Formular `Neues Event` unter `.github/ISSUE_TEMPLATE/02-neues-event.yml` setzt den Issue-Typ `Event` vorausgefüllt. Der Titel nennt Hauptact oder Eventname. In der GitHub-Seitenleiste stehen `Start date` für das Veranstaltungsdatum, `City`, `Venue`, `Veranstalter` und `Preis` in EUR. Unter `Labels` werden die belegten Acts über die blauen Künstlerlabels zugeordnet. Der Issue-Text erfasst Kategorie, Quellen und die weiteren Angaben für die Event-MDX, etwa Rollen im Line-up und Running Order.

Verbindliche Regeln:

- Ein Issue beschreibt genau ein Event.
- Ein weiteres Event erhält ein eigenes Issue.
- Die Event-MDX wird aus den Issue-Daten erstellt oder vervollständigt.
- Unbekannte Issue-Field-Werte bleiben leer. Im MDX-Frontmatter kann `TBA` stehen, soweit das jeweilige Feld dies vorsieht.
- Medien-, Setlist-, Album-, SEO- und Social-Schritte bleiben nachgelagerte, wiederholbare Aufgaben desselben Issues.

## Interaktiver Event-Assistent

Alle Arbeitsschritte lassen sich über ein gemeinsames Auswahlmenü starten:

```bash
npm run event
```

Der Assistent fragt die jeweils benötigten Parameter ab, validiert Datumswerte und ASINs und zeigt das konkrete npm-Kommando vor der Ausführung an. Schreibende Optionen wie `--write` müssen ausdrücklich bestätigt werden. Nach jedem Schritt kann direkt der nächste ausgewählt werden.

Die einzelnen Kommandos unter `event:*` bleiben für Automationen, Dokumentation und direkte Aufrufe erhalten.

Das gemeinsame MDX-Gerüst bleibt zentral in `scripts/event/render.ts`. Eine spätere Issue-Automation soll diesen Renderer verwenden, damit Imports, `EventFacts`, Galerie-, Video-, Setlist-, Album- und SEO-Felder nicht an mehreren Stellen implementiert werden.

Event-Seiten sollen strukturiertes Frontmatter besitzen, damit `src/components/EventSeo.astro` daraus JSON-LD, Open-Graph- und Twitter-Metadaten erzeugen kann.

## Voraussetzungen

- Node.js und npm
- `exiftool` für den Medienschritt (`brew install exiftool` unter macOS)
- `.env` mit `SETLIST_API_KEY` für den Setlist-Schritt

Optionale Konfiguration:

```dotenv
GALLERY_ROOT=./src/content/gallery
GALLERY_INBOX=./src/content/gallery/inbox
GALLERY_OUTBOX=./src/content/gallery/outbox
EVENTS_ROOT=./src/content/docs/events
EXIFTOOL_PATH=/opt/homebrew/bin/exiftool
SETLIST_USER_AGENT=heiko@fanieng.com
SETLIST_REQUEST_DELAY_MS=1000
SETLIST_MAX_RETRIES=3
AMAZON_HOST=www.amazon.de
AMAZON_AFFILIATE_TAG=mysteryland-21
```

## Event-Frontmatter

Neue oder nachgezogene Event-MDX-Dateien sollen mindestens diese Felder verwenden:

```yaml
title: "Sondaschule live in Dortmund, Westfalenhalle - 11. Dezember 2027"
sidebar:
  label: "Sondaschule"
displayTitle: "Sondaschule"
description: "Eventbericht über das Konzert von Sondaschule in der Westfalenhalle Dortmund am 11.12.2027."
tour: "25 Jahre - Mega Circle Pott"
artist: ["Sondaschule"]
runningOrder:
  - artist: "Sondaschule"
    start: "20:00"
category: "Konzert"
ticketCategory: "Stehplatz Innenraum"
support: "TBA"
status: "scheduled"
pubDate: 2027-12-11
country: "Deutschland"
city: "Dortmund"
venue: "Westfalenhalle"
price: 66.40
asin: "B0F48VP6V8"
ogImage: "/og/events/2027/2027-12-11.jpg"
canonicalUrl: "/events/2027/2027-12-11/"
tags: ["Ticket", "€66.40", "Deutschland", "Westfalenhalle", "Konzert", "25 Jahre - Mega Circle Pott", "Dortmund", "Sondaschule", "2027"]
```

Konventionen:

- `title`: aussagekräftiger Seitentitel für Browser-Title, Open Graph und JSON-LD, z.B. `Sondaschule live in Dortmund, Westfalenhalle - 11. Dezember 2027`
- `sidebar.label`: kompaktes Menülabel, in der Regel der Headliner oder Festivalname
- `displayTitle`: kompakte sichtbare H1, in der Regel der Headliner oder Festivalname
- Strukturierte Veranstaltungsdaten werden einmal im Frontmatter gepflegt. `<EventFacts />` liest sie direkt. Ein separates `subtitle`-Feld wird nicht mehr erzeugt.
- Darstellungsvarianten stehen an der Komponente, etwa `tourLabel="Veranstaltung"`, `priceNote="zzgl. Vorverkaufsgebühr"` oder `hide={["Land"]}`. Für ein Line-up kann `lineup={frontmatter.artist}` verwendet werden.
- Für Festivals und TV-Shows wird der Eventname bevorzugt, z.B. `BOB!Fest in Mönchengladbach, SparkassenPark - 25. Juli 2026`.
- `category`: `Konzert`, `Festival`, `Lesung`, `Musical` oder `TBA`
- `status`: `scheduled`, `postponed`, `cancelled`, `completed` oder `TBA`
- `ticketCategory`: z.B. `Stehplatz Innenraum`, `Sitzplatz`, `Front of Stage`, `TBA`
- `support` und `guest`: String oder Array, unbekannt als `TBA`. `support: []` bedeutet ausdrücklich „keine Vorband“. Bei geplanten Events erscheint auch unbekannter Support. Für historische Seiten lässt sich die Anzeige mit `showUnknownSupport` beibehalten.
- Fehlende Preise bleiben im Frontmatter offen. `showUnknownPrice` zeigt dafür „TBA“ an. Ein Preis von 0 bedeutet kostenlosen Eintritt.
- `runningOrder`: bei Festivals die belegte zeitliche Reihenfolge mit Künstler, Beginn und optionalem Ende; nicht aus der Reihenfolge des `artist`-Arrays ableiten
- `canonicalUrl`: `/events/YYYY/YYYY-MM-DD/`
- `ogImage`: öffentlicher Pfad unter `/og/events/YYYY/YYYY-MM-DD.jpg`

`TBA` ist bewusst erlaubt. Fehlende Informationen sollen nicht geraten werden.

## 1. Bilder importieren

Modul: `scripts/event/media.ts`

```bash
npm run event:media
```

Die aus Apple Photos exportierten Bilder müssen vorher in dieser Inbox liegen:

```text
src/content/gallery/inbox/
```

Das Skript:

- liest Datum und Uhrzeit bevorzugt aus einem bereits passenden Dateinamen,
- verwendet danach EXIF-Erstellungsdaten und ersatzweise das Datum aus dem Bildtitel,
- benennt die Datei als `YYYY-MM-DD_HH-MM-SS.ext`,
- verschiebt sie nach `src/content/gallery/YYYY/MM/DD/`,
- erzeugt keine Sidecar-Dateien,
- überschreibt keine vorhandenen Dateien.

Beispiel:

```text
IMG_1234.JPG -> 2014/10/11/2014-10-11_19-00-01.jpg
```

Dateien ohne verwertbares Datum bleiben in der Inbox. Das Skript beendet den Lauf dann mit einem Fehler.

### Konzert über Mitternacht

Im [Bildimport](http://localhost:4322/__media-import/) den Konzerttag wählen. Unter **Fotos nach Mitternacht** bei Bedarf die letzte einzubeziehende Minute des Folgetags auswählen. Standardmäßig gilt nur der Konzerttag. Die zusätzliche Auswahl gilt für das Schlagwort `Foto`. Vor dem Bestätigen die Motive prüfen, besonders bei einem weiteren Event am Folgetag.

Beispielsweise landet ein Foto vom 25.11.2018 um 00:13:33 Uhr beim Konzert vom 24.11.2018 unter `2018/11/24/2018-11-25_00-13-33.jpg`. So sortiert der Galerieabgleich die Zugabe hinter den Aufnahmen vor Mitternacht. EXIF-Daten bleiben unverändert.

## 2. Galerie einer bestehenden Event-MDX synchronisieren

Modul: `scripts/event/gallery.ts`

```bash
npm run event:gallery -- <YYYY-MM-DD>
```

Beispiel:

```bash
npm run event:gallery -- 2026-07-17
```

Das Skript ist für die Nachpflege nach einem Event gedacht. Es:

- liest alle Bilder aus `src/content/gallery/YYYY/MM/DD/`,
- ergänzt fehlende Bild-Imports in der bereits vorhandenen Event-MDX,
- synchronisiert den `<Gallery>`-Block in chronologischer Reihenfolge,
- erhält individuell gepflegte `alt`- und `title`-Texte vorhandener Bilder,
- erzeugt für neue Konzertfotos zunächst Alt-Text und Uhrzeit aus Eventtitel und Dateiname,
- verändert weder Frontmatter noch Bericht, Videos, Setlist oder Album,
- kann wiederholt ausgeführt werden, ohne Duplikate zu erzeugen.

Eine Vorschau ohne Schreibzugriff ist möglich mit:

```bash
npm run event:gallery -- 2026-07-17 --dry-run
```

## 3. Open-Graph-Bild erzeugen

Modul: `scripts/event/og.ts`

```bash
npm run event:og -- <YYYY-MM-DD>
```

Beispiel:

```bash
npm run event:og -- 2027-12-11
```

Das Skript:

- nimmt standardmäßig das erste Bild aus `src/content/gallery/YYYY/MM/DD/`,
- erzeugt ein 1200x630-JPG mit schwarzem Hintergrund,
- speichert es unter `public/og/events/YYYY/YYYY-MM-DD.jpg`,
- kann optional mit einem expliziten Quellbild aufgerufen werden:

```bash
npm run event:og -- 2027-12-11 src/content/gallery/2027/12/11/2027-12-11_19-30-00.jpg
```

Die Galerie bleibt bewusst in `src/content/gallery`. Nur das abgeleitete OG-Bild liegt öffentlich in `public/og/events`.

## 4. Event-SEO prüfen und nachziehen

Modul: `scripts/event/seo.ts`

```bash
npm run event:seo
```

Das Skript läuft standardmäßig im Audit-Modus und zeigt nur an, welche Event-Dateien angepasst würden.

```bash
npm run event:seo -- --write
```

Das Skript:

- prüft alle Event-MDX-Dateien unter `src/content/docs/events`,
- erzeugt fehlende OG-Bilder aus vorhandenen Gallery-Bildern,
- setzt `ogImage` auf `/og/events/YYYY/YYYY-MM-DD.jpg`,
- setzt als bewussten Fallback `/apple-touch-icon.png`, wenn es keine Gallery-Quelle gibt,
- ersetzt nur eindeutig schwache Import-Descriptions wie `Artist am YYYY-MM-DD in Stadt, Venue.`,
- überschreibt keine bereits individuell gepflegten Event-Descriptions.

## 5. Social-Outbox erzeugen

Modul: `scripts/event/outbox.ts`

```bash
npm run event:outbox
```

Beispiel:

```bash
npm run event:outbox
```

Das Skript:

- sucht alle noch bevorstehenden Events anhand des Event-Frontmatters,
- verarbeitet alle Bilder aus `src/content/gallery/YYYY/MM/DD/`,
- erzeugt pro Quellbild kanaloptimierte JPGs für Facebook, Instagram und WhatsApp Status,
- speichert sie gebündelt unter `src/content/gallery/outbox/<kanal>/`,
- ersetzt bei einem Komplettlauf die Outbox, sobald alle Kanalordner erfolgreich gerendert sind,
- aktualisiert bei einem Einzel-Event nur die Ausgabe dieses Datums und übernimmt die übrigen Events,
- verwendet schwarze Balken statt Beschnitt, damit Ticket-Scans, Plakate und 4:3-Fotos vollständig bleiben.

Ausgabeformate:

```text
facebook/        1200x630
instagram/       1080x1350
whatsapp-status/ 1080x1920
```

Optional kann ein einzelnes Event gezielt neu erzeugt werden:

```bash
npm run event:outbox -- 2027-12-11
```

Die Outbox ist bewusst nicht öffentliches Site-Output-Verzeichnis, sondern ein Arbeitsbereich für Uploads zu Facebook, Instagram und WhatsApp.

## 6. Veröffentlichungs-Paket für ein Event erzeugen

Modul: `scripts/event/social.ts`

```bash
npm run event:social -- <YYYY-MM-DD>
```

Beispiel:

```bash
npm run event:social -- 2026-07-17
```

Anders als die allgemeine Event-Outbox verwendet dieses Skript eine redaktionelle Bildauswahl und fertige Begleittexte für genau ein Event. Die Auswahl wird direkt im Frontmatter der Event-MDX gepflegt:

```yaml
social:
  enabled: true
  lead: "Drei Jahre Pause, volle Stadionkulisse und ein besonderer Gastmoment."
  hashtags: ["DieTotenHosen", "Köln", "RheinEnergieStadion", "Mysteryland"]
  images: ["20-56-41", "21-44-15", "22-12-20"]
```

Die Einträge unter `images` sind eindeutige Bestandteile der Dateinamen im Galerieordner des Events. Das Skript:

- erzeugt die ausgewählten Motive für Facebook (1200x630), Instagram (1080x1350) und WhatsApp (1080x1920),
- erhält das vollständige Foto vor einem abgedunkelten, weichgezeichneten Hintergrund,
- schreibt plattformspezifische Texte mit Lead, Hashtags und kanonischer Event-URL,
- legt ein Manifest mit Quellen, Ausgabeformaten und Zielpfaden an,
- ersetzt nur das Paket des ausgewählten Events unter `social-outbox/<YYYY-MM-DD>/`.

Beide Exportbefehle rendern zuerst in einem Arbeitsverzeichnis neben dem Ziel.
Ein fehlendes oder beschädigtes Quellbild lässt den bisherigen Export bestehen.
Nach einem harten Prozessabbruch kann `.<Zielname>.exporting/` zurückbleiben.
Vor einem erneuten Lauf prüfen, ob noch ein Export aktiv ist. Falls das Ziel fehlt
und der Unterordner `previous/` existiert, diesen an den ursprünglichen Zielpfad
zurückverschieben. Das verwaiste Arbeitsverzeichnis anschließend entfernen.

`social-outbox/` ist in Git ignoriert. Die Inhalte sind lokale, reproduzierbare Upload-Artefakte und werden nicht mit der Website veröffentlicht.

## 7. Album ergänzen

Modul: `scripts/event/album.ts`

```bash
npm run event:album -- <YYYY-MM-DD> <ASIN>
```

Beispiel:

```bash
npm run event:album -- 2014-10-11 B00MU78CTM
```

Das Skript:

- liest Titel und Cover des Albums anhand der ASIN von Amazon,
- speichert jedes Cover zentral unter `src/content/gallery/cover/<ASIN>.<ext>`,
- verwendet dieselbe Coverdatei in allen Events mit identischer ASIN,
- ergänzt die ASIN im Frontmatter, falls sie dort noch fehlt,
- fügt eine Album-Card mit Astro-`Image` ein,
- unterstützt mehrere Alben durch wiederholte Aufrufe,
- verhindert doppelte ASINs,
- stoppt vor dem Schreiben, wenn Amazon für eine neue ASIN bytegleich ein bereits verwendetes Cover liefert.

Bereits vorhandene Remote- oder alte eventbezogene Cover lassen sich zentralisieren mit:

```bash
npm run event:covers
```

Das Skript migriert Dateien nach `src/content/gallery/cover`, reduziert identische ASINs auf eine kanonische Datei und aktualisiert die Imports aller Event-MDX-Dateien.

## 8. Setlists ergänzen

Modul: `scripts/event/setlist.ts`

```bash
npm run event:setlist -- <YYYY-MM-DD>
```

Beispiel:

```bash
npm run event:setlist -- 2025-07-26
```

Das Skript liest Datum, Stadt, Venue und das vollständige `artist`-Array aus der vorhandenen Event-MDX. Es sucht die Setlists bei setlist.fm und schreibt sie direkt in den Abschnitt `## Setlist`, `## Setlists` oder `## Setlisten`.

Ist die konkrete Setlist bereits bekannt, kann sie direkt per URL abgerufen werden:

```bash
npm run event:setlist -- 2026-09-01 --url https://www.setlist.fm/setlist/orchestral-manoeuvres-in-the-dark/2026/kemnader-see-bochum-germany-4b4a13b6.html
```

Dies umgeht abweichende Ortsbezeichnungen (z. B. Witten/Bochum). Datum und Artist müssen weiterhin zum Event passen; `OMD` wird als Alias von `Orchestral Manoeuvres in the Dark` erkannt. Der API-Key bleibt erforderlich. Vorhandene Setlists werden nicht überschrieben.

Bei einem Einzelkonzert wird eine Card mit dem Titel `Songs` erzeugt. Bei einem Festival wird für jeden Artist mit gefundener Setlist eine eigene Card angelegt und die Überschrift auf `## Setlists` vereinheitlicht.

Für Festivals gilt:

- Jeder auftretende Künstler muss als eigener Eintrag im Frontmatter-Array `artist` stehen.
- Die Ausgabe folgt `runningOrder`. Ohne dieses Feld bleibt die Reihenfolge des `artist`-Arrays erhalten.
- Bereits vorhandene Künstler-Cards bleiben erhalten.
- Das Skript ergänzt nur noch fehlende Setlists und kann erneut ausgeführt werden.
- Künstler ohne gefundene Setlist werden am Ende gemeldet und verhindern nicht, dass andere Treffer gespeichert werden.
- Die Suche erfolgt zunächst gemeinsam nach Datum und Stadt. Weitere API-Seiten und gezielte Artist-Abfragen werden nur abgerufen, wenn noch Künstler fehlen.
- Schreibvarianten wie `Phil Campbell’s Bastard Sons` und `Phil Campbell and the Bastard Sons` werden normalisiert, bevor eine zusätzliche Artist-Abfrage ausgelöst wird.
- API-Anfragen werden standardmäßig um eine Sekunde gedrosselt. Bei HTTP 429 respektiert das Skript `Retry-After` und versucht die Anfrage mit Backoff erneut.
- Bereits gefundene Setlists werden auch dann geschrieben, wenn eine spätere Artist-Abfrage nach allen Wiederholungen fehlschlägt. Ein erneuter Lauf ergänzt nur die noch fehlenden Künstler.

Beispiel:

```yaml
artist: ["Alice Cooper", "Danko Jones", "H-BLOCKX", "The New Roses", "Thundermother", "Ugly Kid Joe"]
```

## Künstlerprofile pflegen

Künstlerprofile liegen in `src/content/docs/artists/`. Die Einträge im Eventarchiv liefern die Termine für die Künstlerseiten.

Artist-Profile verwenden mindestens dieses Frontmatter:

```yaml
title: "Donots"
description: "Artist-Profil zu Donots im Mysteryland Konzertarchiv."
artistName: "Donots"
artistPage: "/artists/donots/"
artistType: "TBA"
aliases: []
origin: "TBA"
country: "TBA"
artistStatus: "TBA"
website: "TBA"
musicbrainzId: "TBA"
wikidataId: "TBA"
canonicalUrl: "/artists/donots/"
tags: ["Artist", "TBA"]
```

Tritt ein Artist unter einem abweichenden Namen auf, bleibt `artist` der kanonische Name für Artist-Profil, Statistik und strukturierte Daten. Der historische Auftrittsname wird am Event separat gepflegt:

```yaml
artist: ["die ärzte"]
performingAs: "Nackt unter Kannibalen"
```

Der zentrale Renderer ergänzt `performingAs` in den `EventFacts`; `EventSeo.astro` gibt den Wert als `alternateName` im JSON-LD aus.

`website` ist die offizielle externe Artist-URL. Unbekannte Websites bleiben `TBA`.

Support-Links in `EventFacts` zeigen auf die offiziellen externen URLs. Die Namen und ihre Reihenfolge kommen aus dem Frontmatter. Die Komponente ordnet die Links anhand der Namen zu:

```mdx
<EventFacts artistLinks={{
  "Donots": "https://www.donots.com/",
  "Agnostic Front": "https://www.agnosticfront.com/"
}} />
```

Bei generierten Events kann der zentrale Renderer dafür `supportLinks` verwenden:

```js
supportLinks: [
  { label: 'Donots', href: 'https://www.donots.com/' },
  { label: 'Agnostic Front', href: 'https://www.agnosticfront.com/' },
]
```

Die Artist-Seiten werden bewusst noch nicht in der Sidebar eingebunden. Menüs, Artist-Übersichten und Statistikseiten werden später auf dieser Struktur aufgebaut.

## Prüfung

Nach jedem Event:

```bash
npm exec astro check
npm run build
```
