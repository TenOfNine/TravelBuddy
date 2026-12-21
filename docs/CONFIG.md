# TravelBuddy – Reise-Config erstellen

Diese Anleitung beschreibt vollständig, wie eine Reise für TravelBuddy als JSON angelegt wird.
Sie richtet sich an Menschen **und an KI-Assistenten**, die das Projekt nicht kennen – zum Beispiel,
um Buchungsbestätigungen (Flug, Hotel, Mietwagen) in eine Config umzuwandeln.

- Maschinenlesbares Schema: [`travelbuddy.schema.json`](travelbuddy.schema.json) (JSON Schema 2020-12)
- Vollständiges Beispiel mit erfundenen Daten: [`../examples/beispiel.json`](../examples/beispiel.json)
- Interaktiv statt von Hand: der **TripCreator** (`/creator/` der App)

---

## 1. Kurzfassung für KI-Assistenten

**Aufgabe:** Erzeuge aus den bereitgestellten Unterlagen **genau ein JSON-Objekt** nach dem Format unten.
Gib nur das JSON aus (ohne Kommentare, ohne Erklärtext im JSON).

**Pflicht:** `schema` (immer `1`) und `trip.title`. Alles andere ist optional – lass Felder weg, die du nicht sicher kennst.

**Die wichtigsten Regeln:**

1. **Nichts erfinden.** Nur Angaben aus den Unterlagen übernehmen. Unbekannt → Feld weglassen.
   Abgeleitete oder geschätzte Zeiten mit `depApprox`/`arrApprox`/`approx: true` markieren.
2. **Zeiten = Ortszeit mit UTC-Offset des jeweiligen Orts an diesem Datum**, Format
   `YYYY-MM-DDTHH:MM:SS±HH:MM`. Buchungsbestätigungen nennen fast immer Ortszeiten.
   Sommerzeit beachten (siehe Abschnitt 4).
3. **Flughäfen als IATA-Code** (3 Großbuchstaben, z. B. `FRA`, `LIS`). Daraus ermittelt die App Ort und Kartenposition.
4. **Ein Flug-Eintrag pro Richtung/Buchung** (z. B. „Hinflug“, „Rückflug“), Umstiege als mehrere `legs` in Reihenfolge.
   Fehlen Zwischenzeiten bei Umstiegen, aus Flugdauer und Gesamtzeit ableiten und als ungefähr markieren – oder weglassen.
5. **Keine Zahlungs- oder Ausweisdaten** (Kreditkarten, IBAN, Pass-/Ausweisnummern). Buchungs- und Ticketnummern sind erlaubt.
6. **Personennamen** nur übernehmen, wenn ausdrücklich gewünscht; sonst `"Person 1"`, `"Person 2"` …
7. **Keine Felder erfinden**, die hier nicht beschrieben sind (unbekannte Felder werden ignoriert).
8. Am Ende die **Prüfliste** (Abschnitt 8) durchgehen.

---

## 2. Grundgerüst

```json
{
  "schema": 1,
  "trip": { "title": "Algarve", "tz": "Europe/Lisbon", "homeTz": "Europe/Berlin" },
  "location": { "name": "Lagos", "lat": 37.10, "lon": -8.67 },
  "flights": [],
  "stays": [],
  "cars": [],
  "places": [],
  "events": [],
  "infos": [],
  "packing": [],
  "notes": ""
}
```

Leere Listen dürfen auch ganz fehlen.

---

## 3. Felder im Detail

### `trip` (Pflicht)

| Feld | Typ | Pflicht | Bedeutung |
|---|---|---|---|
| `title` | Text | **ja** | Name der Reise, kurz (z. B. Zielort) |
| `subtitle` | Text | nein | Zweite Zeile; leer = automatisch „Ort · Zeitraum“ |
| `id` | Text | nein | Kennung `a-z0-9-`; leer = aus dem Titel gebildet. Gleiche Kennung beim Import = „bestehende Reise aktualisieren“ |
| `tz` | Text | nein | Zeitzone des Reiseziels als IANA-Name, z. B. `Europe/Lisbon` (Standard `Europe/Berlin`) |
| `homeTz` | Text | nein | Heimat-Zeitzone (Standard `Europe/Berlin`) |
| `start`, `end` | Zeit | nein | Nur setzen, wenn der Zeitraum nicht aus den Terminen hervorgeht |
| `nights` | Zahl | nein | Nur setzen, wenn die automatische Berechnung (aus Unterkünften) nicht passt |

### `location` – Reiseziel (für Wetter, Sonne, Aurora, Karte)

| Feld | Typ | Bedeutung |
|---|---|---|
| `name` | Text | Ortsname für die Anzeige |
| `lat`, `lon` | Zahl | Dezimalgrad, z. B. `38.72`, `-9.14` (Breite −90…90, Länge −180…180) |

Ohne `location` bleiben Wetter, Sonne und Aurora leer.

### `features` – Bereiche ein-/ausschalten

Alle Werte `true`/`false`, fehlend = `true`:
`timeline`, `map`, `flights`, `cars`, `stays`, `places`, `infos`, `weather`, `aurora`, `sun`, `packing`, `notes`.
Den Aurora-Tracker nur bei Zielen in Polarnähe einschalten, sonst `"aurora": false`.

### `flights[]` – Flüge

Ein Eintrag je Richtung bzw. Buchung.

| Feld | Typ | Bedeutung |
|---|---|---|
| `label` | Text | z. B. `"Hinflug"`, `"Rückflug"`, `"Inlandsflug"` |
| `airline` | Text | Ausführende/buchende Airline |
| `booking` | Text | Buchungsnummer/PNR (z. B. `"ABC123"`) |
| `info` | Text | z. B. Buchungsklasse `"Economy"` |
| `legs[]` | Liste | Teilstrecken in Flugreihenfolge (siehe unten) |
| `pax[]` | Liste | Reisende (siehe unten) |

**`legs[]`** (Teilstrecke):

| Feld | Typ | Bedeutung |
|---|---|---|
| `no` | Text | Flugnummer, z. B. `"XX123"` |
| `from`, `to` | Text | IATA-Codes, z. B. `"STR"` → `"BER"` |
| `fromName`, `toName` | Text | Anzeigename, z. B. `"Frankfurt"` |
| `dep`, `arr` | Zeit | Abflug/Ankunft in **Ortszeit des jeweiligen Flughafens** mit Offset |
| `depApprox`, `arrApprox` | bool | `true`, wenn die Zeit abgeleitet/geschätzt ist |
| `depZone`, `arrZone` | Text | Kurzes Zonen-Label für die Anzeige, z. B. `"DE"`, `"FI"` (optional) |
| `note` | Text | z. B. Terminals `"Frankfurt T1 → Lissabon T1"` |
| `fromLat`/`fromLon`, `toLat`/`toLon` | Zahl | Nur für Flugplätze ohne IATA-Code in der App-Datenbank |

Die App berechnet Gesamtdauer, Stopps und Umstiegszeiten selbst.

**`pax[]`** (Reisende):

| Feld | Typ | Bedeutung |
|---|---|---|
| `name` | Text | `"Person 1"` o. Ä. (echte Namen nur auf Wunsch) |
| `ticket` | Text | E-Ticket-Nummer |
| `seat` | Text | Sitzplatz oder `"Beim Check-in"` |
| `bags` | Liste Text | Gepäck, eine Zeile je Posten, z. B. `"1 Koffer (23 kg)"` |

### `stays[]` – Unterkünfte

| Feld | Typ | Bedeutung |
|---|---|---|
| `name` | Text | Name der Unterkunft |
| `address` | Text | Postanschrift |
| `mapsQuery` | Text | Suchbegriff für Google Maps (leer = Adresse) |
| `lat`, `lon` | Zahl | Position für die Karte (sonst wird `location` verwendet) |
| `booking` | Text | Buchungsnummer |
| `refs[]` | Liste | Weitere Nummern: `{ "label": "Anreise-Nr.", "value": "1234" }` |
| `checkin` | Objekt | `{ "t": Zeit, "text": "15:00–18:00" }` |
| `checkout` | Objekt | `{ "t": Zeit, "text": "bis 10:00", "noTime": true/false }` |
| `links[]` | Liste | `{ "label": "Gästeportal", "url": "https://…" }` – nur `https://` |
| `phone` | Text | Telefon international, z. B. `"+351210000000"` |
| `whatsapp` | Text | Link `"https://wa.me/351210000000"` |
| `note` | Text | Hinweise (Schlüsselbox, Zugangscode-Info …) |

Ist eine Uhrzeit unbekannt (z. B. Check-out „siehe Portal“): Datum mit plausibler Uhrzeit setzen
(z. B. `T10:00`) und `"noTime": true` – dann zeigt die App „Uhrzeit offen“.

### `cars[]` – Mietwagen

| Feld | Typ | Bedeutung |
|---|---|---|
| `provider` | Text | Vermieter (z. B. `"Beispiel-Autovermietung"`) |
| `broker` | Text | Vermittler/Buchungsportal |
| `booking` | Text | Buchungsnummer |
| `vehicle` | Text | Fahrzeug/Kategorie |
| `features` | Text | Ausstattung (Türen, Getriebe …) |
| `extras`, `km`, `fuel` | Text | Extras, Kilometerregelung, Tankregelung |
| `pickup`, `return` | Objekt | `{ "t": Zeit, "place": "Flughafen Faro (FAO)", "airport": "FAO", "lat": …, "lon": … }` |
| `phone`, `hours` | Text | Telefon der Station, Öffnungszeiten |
| `insurance` | Liste Text | Versicherungsleistungen, eine Zeile je Punkt |
| `deposit` | Text | Kaution |
| `note` | Text | z. B. Fahrzeit zur Unterkunft |

Für die Karte genügt bei Flughafen-Stationen `airport` (IATA) **oder** ein IATA-Code in Klammern im `place`.

### `places[]` – Karten-Shortcuts (Google-Maps-Links)

| Feld | Typ | Bedeutung |
|---|---|---|
| `label` | Text | Kategorie-Überschrift, z. B. `"Einkaufen"` |
| `name` | Text | Anzeigename |
| `q` | Text | Suchbegriff/Adresse für Google Maps (möglichst eindeutig, mit Ort und Land) |
| `kind` | Text | `stay`, `flight`, `car`, `shop`, `fuel`, `other` (bestimmt die Farbe) |
| `note` | Text | Kurzer Hinweis |
| `lat`, `lon` | Zahl | Optional; dann zusätzlich als Punkt auf der Karte |

### `events[]` – eigene Termine

Für alles, was nicht aus Flügen, Mietwagen oder Unterkünften entsteht (Touren, Restaurant, Abfahrt …).

| Feld | Typ | Bedeutung |
|---|---|---|
| `t` | Zeit | **Pflicht für die Anzeige** |
| `title` | Text | Titel |
| `detail` | Text | Details |
| `kind` | Text | `flight`, `car`, `stay`, `other` (Farbe) |
| `zone` | Text | Kurzes Zonen-Label (optional) |
| `approx`, `noTime` | bool | Zeit ungefähr / Uhrzeit offen |
| `lat`/`lon` oder `airport` | | Ort für die Karte (optional) |
| `place` | Text | Ortsname für die Karte (optional) |

### `infos` – „Gut zu wissen“

Liste von Paaren: `[["Notruf", "112"], ["Währung", "Euro"]]`.

### `packing`, `notes`

- `packing`: `[{ "text": "Stirnlampe", "done": false }]`
- `notes`: freier Text

Beide sind optional. Beim Import in eine bestehende Reise werden sie zusammengeführt, nicht überschrieben.

---

## 4. Zeitangaben richtig schreiben

Format: `YYYY-MM-DDTHH:MM:SS±HH:MM` – **Ortszeit plus der Offset, der an diesem Ort an diesem Tag gilt.**

| Zeitzone | Winter (Ende Okt. – Ende März) | Sommer |
|---|---|---|
| `Europe/London`, `Europe/Lisbon` | `+00:00` | `+01:00` |
| `Europe/Berlin`, `Europe/Paris`, `Europe/Rome`, `Europe/Madrid` | `+01:00` | `+02:00` |
| `Europe/Athens`, `Europe/Bucharest` | `+02:00` | `+03:00` |
| `Atlantic/Reykjavik` | `+00:00` | `+00:00` (keine Sommerzeit) |

In der EU wechselt die Sommerzeit am letzten Sonntag im März und am letzten Sonntag im Oktober.
Für andere Länder den Offset zum jeweiligen Datum prüfen.

**Beispiel:** Abflug Frankfurt 09:00 und Ankunft Lissabon 11:05 am 10. Mai (Sommerzeit):
`"dep": "2027-05-10T09:00:00+02:00"`, `"arr": "2027-05-10T11:05:00+01:00"`.

**Plausibilitätsprüfung:** `arr` muss nach `dep` liegen, und die Differenz muss zur angegebenen Flugdauer passen.

---

## 5. Was die App automatisch macht

- **Zeitstrahl:** aus allen Flug-Teilstrecken (Abflug + Ankunft), Mietwagen (Abholung + Rückgabe), Unterkünften (Check-in + Check-out) und `events`, nach Zeit sortiert
- **Umstiegszeiten, Flugdauer, Anzahl Stopps** aus den `legs`
- **Kartenpositionen** von Flughäfen aus den IATA-Codes
- **Zeitraum, Anzahl Nächte, Untertitel**, falls nicht angegeben
- **Sonnenauf- und -untergang** aus `location`

Nichts davon muss in der Config stehen.

---

## 6. Vorgehen: Buchungsbestätigungen umwandeln

1. Zielort bestimmen → `trip.title`, `trip.tz` (IANA), `location` (Koordinaten des Zielorts).
2. Jede Flugbuchung → ein `flights`-Eintrag; jede Flugnummer → eine Teilstrecke in `legs`.
   Gepäck und Tickets je Person in `pax`.
3. Jede Unterkunft → `stays` mit Check-in/-out, Buchungsnummer, Adresse, Kontakt, Portal-Link.
4. Mietwagen → `cars` mit Abholung/Rückgabe, Station (IATA wenn Flughafen), Versicherung als Liste.
5. Sinnvolle Shortcuts → `places` (Unterkunft, Flughafen, Supermarkt, Tankstelle …), nur wenn die Orte bekannt sind.
6. Sonstige feste Termine → `events`.
7. Länderinfos → `infos` (nur sichere Fakten, z. B. Notruf 112 in der EU).
8. Prüfliste (Abschnitt 8) abarbeiten und nur das JSON ausgeben.

---

## 7. Minimalbeispiel

```json
{
  "schema": 1,
  "trip": { "title": "Lissabon", "tz": "Europe/Lisbon", "homeTz": "Europe/Berlin" },
  "location": { "name": "Lissabon", "lat": 38.72, "lon": -9.14 },
  "features": { "aurora": false },
  "flights": [
    {
      "label": "Hinflug", "airline": "Beispiel Air", "booking": "ABC123",
      "legs": [
        { "no": "XX100", "from": "FRA", "fromName": "Frankfurt", "dep": "2027-05-10T09:00:00+02:00",
          "to": "LIS", "toName": "Lissabon", "arr": "2027-05-10T11:05:00+01:00" }
      ]
    }
  ],
  "stays": [
    { "name": "Hotel Beispiel", "address": "Rua Exemplo 1, Lissabon",
      "checkin": { "t": "2027-05-10T15:00:00+01:00", "text": "ab 15:00" },
      "checkout": { "t": "2027-05-14T11:00:00+01:00", "text": "bis 11:00" } }
  ]
}
```

---

## 8. Prüfliste vor der Ausgabe

- [ ] `schema` ist `1`, `trip.title` ist gesetzt
- [ ] Alle Zeiten im Format `YYYY-MM-DDTHH:MM:SS±HH:MM`, Offset passend zu Ort **und** Datum (Sommerzeit)
- [ ] Jede Ankunft liegt nach dem zugehörigen Abflug; Umstiegszeiten sind positiv
- [ ] IATA-Codes in Großbuchstaben
- [ ] Geschätzte Zeiten sind als `…Approx`/`approx` markiert
- [ ] Keine Kreditkarten-, Konto- oder Ausweisnummern
- [ ] Personennamen nur, wenn gewünscht
- [ ] Links beginnen mit `https://`
- [ ] Gültiges JSON (keine Kommentare, keine abschließenden Kommas)

---

## 9. Prompt-Vorlage

> Du bekommst Buchungsbestätigungen für eine Reise. Erstelle daraus eine TravelBuddy-Config genau nach der
> angehängten Anleitung `docs/CONFIG.md` (Schema: `docs/travelbuddy.schema.json`). Übernimm nur Angaben aus den
> Unterlagen, schreibe Zeiten als Ortszeit mit dem zum Datum passenden UTC-Offset, verwende für Reisende
> „Person 1“, „Person 2“ und gib ausschließlich das JSON aus. Heimat-Zeitzone: Europe/Berlin.

Das Ergebnis in TravelBuddy unter **Einstellungen → Import** einfügen – oder im **TripCreator** über
„Bestehende Reise laden“ öffnen, nachbearbeiten und von dort übernehmen.

---

## 10. Weitere Formate (zur Vollständigkeit)

- **Code `TB1:…`**: dieselbe Config als JSON, komprimiert (`deflate-raw`) und Base64url-kodiert. Erzeugt die App bzw. der TripCreator; von Hand nicht nötig – JSON wird beim Import genauso akzeptiert.
- **Nur Packliste & Notizen**: `{ "schema": 1, "kind": "personal", "tripId": "…", "tripTitle": "…", "packing": [ … ], "notes": "…" }`
