# TravelBuddy

Offline-fähige Reise-App (PWA) fürs Smartphone: Übersicht, Zeitstrahl, Flüge, Unterkünfte, Mietwagen, Karten-Shortcuts, Wetter, Sonnenauf-/-untergang und Aurora-Tracker.

**Im Repo stehen keine Reisedaten.** Jede Reise wird als Config in die App importiert und nur lokal auf dem Gerät gespeichert.

## Funktionen

- Mehrere Reisen; die aktive Reise wird in den **Einstellungen** (Zahnrad oben rechts) gewählt
- **Import** als Code (`TB1:…`, komprimiert) oder JSON – einfügen, aus der Zwischenablage oder als Datei. Wahlweise als neue Reise oder zum **Überschreiben einer bestehenden Reise** (Packliste und Notizen bleiben erhalten und werden zusammengeführt)
- **Export** als Code, JSON, Datei oder über das Teilen-Menü – wahlweise komplette Reise, nur Reisedaten oder **nur Packliste & Notizen**
- Beim erneuten Import einer vorhandenen Reise oder beim Import von Packliste & Notizen: **Zusammenführen** (Auswahl der neuen Packlisten-Einträge, Notizen anhängen / behalten / ersetzen)
- **Funktionen pro Reise ein-/ausschaltbar**, Grunddaten als Formular, alle Details im JSON-Editor
- Zeitstrahl wird automatisch aus Flügen, Mietwagen und Unterkünften erzeugt, Umstiegszeiten werden berechnet
- **Karte** (offline): Im Zeitstrahl zeigt eine interaktive Karte alle Orte und Strecken der Reise; beim Scrollen wird der aktuelle Eintrag hervorgehoben und die Karte zoomt passend (Flugstrecke bzw. Region vor Ort). Städtenamen erscheinen je nach Zoomstufe. In den Einstellungen lässt sich das Mitführen abschalten – dann zeigt die Karte Orte nur beim Antippen eines Eintrags. Die Übersicht enthält eine Kartenvorschau des Ziellands
- **Helles und dunkles Design**: folgt der Systemeinstellung, in den Einstellungen unter „Darstellung“ fest auf Hell oder Dunkel stellbar
- Sonnenauf-/-untergang, Tageslicht und Dunkelheit werden **lokal berechnet** (offline, für jeden Reisetag)
- Live-Daten ohne API-Key, direkt vom Gerät: Wetter von [Open-Meteo](https://open-meteo.com), Kp-Index von [NOAA SWPC](https://www.swpc.noaa.gov)

## TripCreator

Unter [`/creator/`](https://tenofnine.github.io/TravelBuddy/creator/) lässt sich eine Reise Schritt für Schritt im Formular anlegen:
Flüge mit Teilstrecken (Flughafennamen werden aus dem IATA-Code ergänzt), Unterkünfte, Mietwagen, Orte, Termine, Infos, Packliste.
Zeiten werden als Ortszeit eingegeben, die Zeitzone wählt man pro Feld (Heimat/Ziel). Die Seite prüft die Eingaben laufend
und gibt am Ende Code, JSON oder Datei aus – oder übergibt die Reise direkt an TravelBuddy im selben Browser.
Bestehende Configs lassen sich laden und weiterbearbeiten.

**Datenschutz:** Der Entwurf liegt nur im `localStorage` des Browsers. Eine Content-Security-Policy erlaubt der Seite
ausschließlich Zugriffe auf den eigenen Server – Eingaben können den Browser nicht verlassen.

## Reise mit einer KI erstellen

Buchungsbestätigungen zusammen mit [`docs/CONFIG.md`](docs/CONFIG.md) an eine KI geben – dort stehen alle Felder, Regeln
(Zeitzonen, IATA-Codes, keine erfundenen Angaben) und eine Prompt-Vorlage. Das JSON-Schema liegt in
[`docs/travelbuddy.schema.json`](docs/travelbuddy.schema.json).

## Betrieb über GitHub Pages

1. Repo → **Settings → Pages**
2. **Source**: „Deploy from a branch“, **Branch**: `main`, Ordner `/ (root)` → Save
3. Nach ca. 1 Minute läuft die App unter `https://<user>.github.io/<repo>/`

### Auf dem Handy installieren (Android/Chrome)

1. URL in Chrome öffnen
2. Menü ⋮ → **„Zum Startbildschirm hinzufügen“ → „Installieren“**
3. App öffnen, Config einfügen → fertig. Ab jetzt läuft sie offline.

### Updates der App

Nach Änderungen am Code in `sw.js` die Zeile `const CACHE = 'travelbuddy-v10'` hochzählen. Die App holt sich die neue Version beim nächsten Öffnen mit Verbindung (ggf. einmal schließen und neu öffnen).

Reisedaten, Packliste und Notizen bleiben bei Updates erhalten – sie hängen an der Adresse der App. Neu importieren muss man nur, wenn sich die Adresse ändert (z. B. Repo umbenannt oder eigene Domain).

## Config-Format (Schema 1)

> Ausführliche Anleitung mit allen Feldern: **[docs/CONFIG.md](docs/CONFIG.md)**. Die Tabelle unten ist die Kurzfassung.

Vollständiges Beispiel mit erfundenen Daten: [`examples/beispiel.json`](examples/beispiel.json) (in der App über „Beispiel laden“ ausprobierbar).

| Feld | Inhalt |
|---|---|
| `schema` | immer `1` |
| `trip` | `id` (Kennung, wird sonst aus dem Titel gebildet), `title`, optional `subtitle`, `tz` (Zeitzone Ziel, z. B. `Europe/Lisbon`), `homeTz`, optional `start`/`end`/`nights` (sonst berechnet) |
| `location` | `name`, `lat`, `lon` – für Wetter, Sonne und Aurora |
| `features` | `timeline`, `flights`, `cars`, `stays`, `places`, `infos`, `weather`, `aurora`, `sun`, `packing`, `notes` – jeweils `true`/`false` (fehlend = an) |
| `flights[]` | `label`, `airline`, `booking`, `info`, `legs[]` (`no`, `from`, `fromName`, `dep`, `to`, `toName`, `arr`, optional `depApprox`/`arrApprox`, `depZone`/`arrZone`, `note`), `pax[]` (`name`, `ticket`, `seat`, `bags[]`) |
| `cars[]` | `provider`, `broker`, `booking`, `vehicle`, `features`, `extras`, `km`, `fuel`, `pickup`/`return` (`t`, `place`, `mapsQuery`), `phone`, `hours`, `insurance[]`, `deposit`, `note` |
| `stays[]` | `name`, `address`, `mapsQuery`, `booking`, `refs[]` (`label`, `value`), `checkin`/`checkout` (`t`, `text`, optional `noTime`), `links[]` (`label`, `url`), `phone`, `whatsapp`, `note` |
| `places[]` | `label`, `name`, `q` (Suchbegriff/Adresse für Google Maps), `kind` (`stay`, `flight`, `shop`, `fuel`, `other`), `note` |
| `events[]` | eigene Termine: `t`, `title`, `detail`, `kind`, optional `zone`, `approx`, `noTime` |
| `infos` | Liste von `["Bezeichnung", "Wert"]` |
| `packing`, `notes` | optional beim Import/Export: `[{ "text", "done" }]` bzw. Text |

**Nur Packliste & Notizen** (eigenes Format): `{ "schema": 1, "kind": "personal", "tripId", "tripTitle", "packing": [...], "notes": "" }`. Beim Import wählt man die Zielreise.

**Orte auf der Karte** werden so ermittelt:
- Flüge: automatisch über die IATA-Codes in `from`/`to` (Flughafendaten liegen in der App)
- Mietwagen: `pickup`/`return` mit `lat`/`lon`, `airport` (IATA) oder einem IATA-Code in Klammern im Ort, z. B. `"Flughafen Faro (FAO)"`
- Unterkünfte: `lat`/`lon`, sonst `location`
- eigene Termine: `lat`/`lon` oder `airport`; ohne Angabe erscheinen sie nur in der Liste
- Karten-Shortcuts mit `lat`/`lon` werden als kleine Punkte mit angezeigt

**Zeitangaben** immer mit UTC-Offset der jeweiligen Ortszeit, z. B. `2030-01-15T08:30:00+01:00`. Angezeigt wird die Ortszeit aus dem String, unabhängig von der Zeitzone des Handys.

Links aus der Config werden nur angezeigt, wenn sie mit `https://`, `tel:` oder `mailto:` beginnen.

## Kartendaten

- Ländergrenzen: [Natural Earth](https://www.naturalearthdata.com) 1:50m (gemeinfrei), über das Paket [world-atlas](https://github.com/topojson/world-atlas) (ISC), vorprojiziert in `data/world.json`
- Flughäfen: [OurAirports](https://ourairports.com/data/) (gemeinfrei), mittlere und große Flughäfen mit IATA-Code, in `data/airports.json`
- Städte: [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), Orte ab 5.000 Einwohnern über das Paket [all-the-cities](https://github.com/zeke/all-the-cities), auf Namen, Position und Größenstufe reduziert in `data/cities.json`

## Datenschutz

- Reisedaten, Packliste und Notizen liegen nur im Browser-Speicher des Geräts (`localStorage`), unverschlüsselt. Displaysperre nutzen.
- Beim Löschen der Websitedaten in Chrome sind sie weg → nach dem Import einmal exportieren und sicher aufbewahren.
- Die App sendet nur Koordinaten des Reiseziels an Open-Meteo; NOAA wird ohne Parameter abgefragt.
- **Keine echten Configs ins Repo committen.** `.gitignore` schließt `*.travelbuddy.json`, `*.travelbuddy.txt` und `*.code.txt` aus.
