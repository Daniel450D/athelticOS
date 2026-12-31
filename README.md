# Athleten OS

Triathlon-Training für die Familie als installierbare Web-App (PWA): Profile, Trainingsplan im 3+1-Rhythmus, mehrere Wettkämpfe, Garmin-Abgleich, Zwift, Gewicht und BMI, Ernährung vor und nach dem Training.

## In Betrieb nehmen

Oberfläche, Server und Datenbank laufen zusammen in einem Cloudflare Worker. Der kostenlose Tarif ist dafür vorgesehen.

1. Bei [Cloudflare](https://dash.cloudflare.com/sign-up) ein Konto anlegen.
2. **Workers & Pages → Create application → GitHub** wählen und dieses Repository verbinden.
3. Als Projektnamen `athleten-os` eintragen, den Rest unverändert lassen und **Save and Deploy** drücken.
4. Die angezeigte Adresse `https://athleten-os.<konto>.workers.dev` sofort öffnen und das Familienpasswort festlegen. Wer die Adresse zuerst öffnet, legt es fest.
5. Am Handy: iPhone in Safari **Teilen → Zum Home-Bildschirm**, Android in Chrome **Menü → App installieren**.

Danach geht jeder Push auf `main` automatisch live.

## Daten verbinden

**Garmin.** Garmin hat für Privatpersonen keine offizielle Schnittstelle. Die App nutzt dieselben Aufrufe wie die Garmin-Connect-App (über [python-garminconnect](https://github.com/cyberjunky/python-garminconnect) angemeldet). Garmin kann das jederzeit ändern. Die erste Anmeldung läuft einmal pro Person am Computer; den fertigen Befehl zeigt die App unter *Einstellungen → Garmin Connect*. Das Passwort geht nur an Garmin, die App erhält einen Zugriffsschlüssel. Danach gleicht sie viermal täglich ab.

**Zwift.** Zwift in den [Zwift-Verbindungen](https://www.zwift.com/settings/connections) mit Garmin Connect koppeln. Fahrten kommen dann über Garmin mit. Alternativ FIT-Dateien importieren.

**Uhr und Zwift.** Lauf- und Radeinheiten der nächsten zwei Wochen sendet die App auf Wunsch an [Intervals.icu](https://intervals.icu), das sie an Garmin und Zwift weitergibt. Einrichten unter *Einstellungen → Training auf Uhr und Zwift*. Übertragen wird nur der Plan. Die Trainings kommen weiter direkt von Garmin, weil Garmin die Weitergabe seiner Daten über Intervals.icu einschränken will. Schwimmen fehlt, weil Garmin dort Pausen als Strecke erhält.

**Kalender.** Einen iCal-Link hinterlegen (Google, Apple, Outlook). Der Plan weicht vollen Tagen aus.

## Datenschutz

Dieses Repository ist öffentlich und enthält nur Code. Alle Trainings- und Gewichtsdaten liegen in der Datenbank eures Cloudflare-Kontos (SQLite Durable Object, EU) und sind durch das Familienpasswort geschützt. Exporte nie in dieses Repository legen.

## So plant die App

- Drei Wochen steigender Umfang (100, 108, 116 %), dann eine Erholungswoche (60 %). Von Block zu Block etwa 7 % mehr, nie über die eingestellten Höchststunden.
- Schwimmen freitags, lange Ausfahrt samstags, langer Lauf sonntags, am Tag danach immer aktive Erholung. Calisthenics mittwochs, Rumpfstabilität zusätzlich ab 6 Wochenstunden.
- Intensive Einheiten liegen nie an aufeinanderfolgenden Tagen, ausgenommen lange Ausfahrt und langer Lauf am Wochenende. Beim Umlegen schlägt die App passende Änderungen an den Nachbartagen vor (`shared/rebalance.ts`).
- Ziele können Triathlons, Laufevents, Radevents oder Freiwasserschwimmen sein. Ein Lauf- oder Radziel verschiebt die Wochenzeit auf diese Sportart, die anderen laufen kürzer weiter. Freie Strecken werden aus Kilometern und Höhenmetern geschätzt.
- Feste Tage gelten pro Profil (*Einstellungen → Feste Tage*): ein Wochentag nur für eine Sportart oder trainingsfrei. Ein reiner Schwimmtag bekommt jede Woche seine Einheit, Schwimmen am Freitag bleibt.
- Wöchentliche Termine wie ein Kurs stehen an derselben Stelle. Sie zählen zum Umfang und bleiben beim Umlegen stehen.
- Mit Dienstplan (*Einstellungen → Dienstplan*) rücken lange und harte Einheiten auf freie Tage. Vor und nach Nachtdiensten, bei Diensten ab 10 Stunden und bei weniger als 11 Stunden Pause bleibt es kurz und locker (`shared/shifts.ts`).
- Ein Foto vom Dienstplan liest Workers AI im eigenen Cloudflare-Konto ab (`worker/roster.ts`). Es wird nicht gespeichert, übernommen werden nur die geprüften Dienste der gesuchten Person. Im kostenlosen Tarif gibt es ein Tageskontingent, danach hilft das Eintragen von Hand.
- Hauptziele bekommen 1 bis 3 Wochen Tapering und danach eine Regenerationswoche. Zwischenziele entlasten nur ihre Woche.
- Der Plan reagiert auf die Wirklichkeit (`shared/adapt.ts`): Unter 80 % geschafftem Umfang in den letzten beiden Belastungswochen sinken diese und die nächste Woche, höchstens um 30 %. War eine Einheit zu viel, werden Intervalle drei Tage lang locker. Verpasstes wird nicht nachgeholt.
- Ein Plan beginnt immer montags. Tage davor zählen nicht als verpasst.
- Erledigte, ausgelassene und von Hand verschobene Einheiten bleiben beim Neuplanen erhalten.

Die Logik steht in `shared/planner.ts`, die Einheiten in `shared/workouts.ts`, die Ernährung in `shared/fuel.ts`, die Beispielgerichte in `shared/dishes.ts`. Die Hinweise ersetzen keine ärztliche Beratung.

## Laufstil-Analyse

*Analyse → Laufstil* misst Haltung und Schritte in einem Seitenvideo. Das Video bleibt auf dem Gerät: [MediaPipe Pose](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) läuft im Browser, Modell (`src/assets`, Apache 2.0) und Rechenkern kommen vom eigenen Worker. Gespeichert werden Messwerte und drei Standbilder hinter dem Familienpasswort.

- `shared/gait.ts` rechnet aus den Gelenkpunkten Schrittfrequenz, Bodenzeit, Winkel und Abstände. `tests/gait.test.ts` prüft das an einem gerechneten Läufer mit bekannten Werten.
- `shared/stride.ts` enthält Zielbereiche, Bewertung, Übungen und Quellen. `src/lib/pose.ts` liest das Video Bild für Bild und erkennt Zeitlupen an der Schrittfrequenz.
- Steht die Kamera zu schräg oder sind die Füße unsicher zu erkennen, fehlen die betroffenen Werte absichtlich.
- Die Sicherheitsregeln in `public/_headers` sperren auch die Nutzungsstatistik, die MediaPipe sonst an Google schickt.

## Entwicklung

```bash
npm install
npm run dev    # http://localhost:8787, eigene lokale Datenbank
npm test
```
