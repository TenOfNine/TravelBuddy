# Hinweise für KI-Assistenten

**TravelBuddy** ist eine statische Offline-PWA (Vanilla-JS-Module, kein Build-Schritt), betrieben über GitHub Pages.
Reisen werden **nicht** im Repo gespeichert, sondern als Config in die App importiert und nur lokal im Browser gehalten.

## Eine Reise anlegen (z. B. aus Buchungsbestätigungen)

→ **[`docs/CONFIG.md`](docs/CONFIG.md)** lesen und genau danach ein JSON erzeugen.
Schema zur Prüfung: [`docs/travelbuddy.schema.json`](docs/travelbuddy.schema.json), Beispiel: [`examples/beispiel.json`](examples/beispiel.json).

## Regeln für Änderungen am Repo

- **Niemals echte Reisedaten committen** (Buchungs-/Ticketnummern, Telefonnummern, Adressen, Namen, Portal-Links).
  Beispiele und Tests nur mit erfundenen Daten. `.gitignore` schließt `*.travelbuddy.json`, `*.travelbuddy.txt`, `*.code.txt` aus.
- Nach Änderungen an App-Dateien in `sw.js` die Cache-Version (`CACHE = 'travelbuddy-vN'`) hochzählen.
- Neue App-Dateien in die `SHELL`-Liste in `sw.js` aufnehmen, damit sie offline verfügbar sind.
- Der TripCreator (`creator/`) darf keine externen Verbindungen aufbauen (CSP in `creator/index.html`).
- Werte aus Configs immer über `esc()` / `safeUrl()` ausgeben.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `index.html`, `style.css`, `sw.js`, `manifest.webmanifest` | App-Hülle, Styles (CSS-Variablen für Hell/Dunkel), Offline-Cache |
| `js/model.js` | Config-Schema: Prüfung (`normalize`), Zeitstrahl (`events`), Zeitraum |
| `js/views.js` | Alle Ansichten als HTML-Strings |
| `js/app.js` | Navigation, Import/Export, Einstellungen, Karten-Anbindung |
| `js/map.js` | Offline-Karte (SVG, Web-Mercator) |
| `js/live.js`, `js/sun.js` | Wetter/Kp-Abruf, Sonnenberechnung |
| `js/codec.js` | `TB1:`-Code (deflate-raw + Base64url) |
| `data/` | Ländergrenzen (Natural Earth), Flughäfen (OurAirports) |
| `creator/` | TripCreator – Reise interaktiv anlegen |
| `docs/` | Config-Dokumentation und JSON-Schema |
