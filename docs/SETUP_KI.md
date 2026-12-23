# Automatisches Lesen von Bildern einschalten

Ohne diese Schritte läuft Redline normal weiter, nur Fotos und Scans werden nicht automatisch gelesen. **Mit der echten KI ist das noch nie gelaufen**, geprüft ist alles nur mit nachgemachten Antworten. Wie gut echte Zeichnungen gelesen werden, weiß also noch niemand. Plane beim ersten Mal Zeit zum Ausprobieren ein.

Du brauchst dafür ein Terminal und Node.js ab Version 22 (<https://nodejs.org>), außerdem den Ordner des Repositorys auf deinem Computer: auf GitHub unter **Code**, **Download ZIP**, entpacken und im Terminal mit `cd` dorthin wechseln.

Voraussetzung: Das Supabase-Projekt für Redline gibt es schon, und die App kennt `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY`.

## 1. Schlüssel holen und Ausgaben begrenzen

1. Auf <https://platform.claude.com> anmelden.
2. Dort ein monatliches Ausgabenlimit einstellen. Das ist die wichtigste Sicherung, denn jeder Besucher kann Lesungen auslösen, die du bezahlst.
3. Einen API-Schlüssel anlegen, am besten nur für Redline. Er wird nur einmal angezeigt.

Der Schlüssel gehört nur zu Supabase, nie in dieses Repository und nie in eine Variable, die mit `VITE_` beginnt. Alles mit `VITE_` landet im Browser.

## 2. In Supabase eintragen

Im Dashboard des Projekts unter **Edge Functions**, dann **Secrets**:

| Name | Wert |
|---|---|
| `ANTHROPIC_API_KEY` | der Schlüssel |
| `AI_READINGS_PER_VISITOR` | freiwillig, Zeichnungen pro Besucher und Tag, sonst 5 |
| `AI_READINGS_PER_DAY` | freiwillig, Zeichnungen aller Besucher pro Tag, sonst 30 |
| `AI_MODEL` | freiwillig, sonst `claude-opus-5-6` |
| `AI_SECONDS` | freiwillig, so lange darf eine Lesung dauern, sonst 130 |

`AI_SECONDS` hängt am Tarif: Supabase bricht eine Funktion im kostenlosen Tarif nach 150 Sekunden ab, im bezahlten nach 400. Dort passt zum Beispiel `380`. Ob 130 Sekunden für große Zeichnungen reichen, ist nicht gemessen.

## 3. Datenbank und Funktion hochladen

Im Ordner des Repositorys:

```
npx supabase login
npx supabase link
npx supabase db push
npx supabase functions deploy read-drawing
```

`link` fragt, welches Projekt gemeint ist, und eventuell nach dem Datenbank-Passwort. Das hast du beim Anlegen des Projekts festgelegt, im Dashboard lässt es sich unter **Database**, **Settings** neu setzen.

`db push` legt die Tabelle für die Limits an. Ohne sie antwortet die Funktion nicht, damit nie ungezählt Geld ausgegeben wird.

## 4. Prüfen

1. `https://DEIN-PROJEKT.supabase.co/functions/v1/read-drawing` im Browser öffnen. Dort muss `{"ready":true}` stehen. Steht dort `false`, fehlt das Secret `ANTHROPIC_API_KEY` oder sein Name ist falsch geschrieben. Bei einer Fehlermeldung ist die Funktion noch nicht hochgeladen.
2. Eine Zeichnung schicken, zum Beispiel aus dem Ordner des Repositorys. Das kostet eine echte Lesung:
   ```
   curl --data-binary @fixtures/skid/drawing-scan.jpg https://DEIN-PROJEKT.supabase.co/functions/v1/read-drawing -o gelesen.json
   ```
   In `gelesen.json` steht das Ergebnis, `graph` mit Maschinen und Leitungen und `uncertain` mit allem, was unsicher ist. Steht dort `{"error":"failed"}`, ist meist der Schlüssel ungültig oder ohne Guthaben, oder die Tabelle fehlt. Der Grund steht in Supabase unter **Edge Functions**, `read-drawing`, **Logs**.
3. Vergleichen, wie gut gelesen wurde (zuerst `npm ci`):
   ```
   node -e "const fs=require('fs');fs.writeFileSync('graph.json',JSON.stringify(JSON.parse(fs.readFileSync('gelesen.json')).graph))"
   node app/score.mjs skid graph.json
   ```
   Das geht mit allen fünf Beispielen in `fixtures/`.
4. In Supabase unter **Table Editor**, `ai_readings`, zählt die Zahl mit. Einmal auch über ein anderes Netz schicken, zum Beispiel über das Handy ohne WLAN: Dann muss eine weitere Zeile dazukommen. Kommt keine dazu, hält die Funktion alle Besucher für denselben, und das Limit pro Besucher muss angepasst werden. Das ließ sich ohne echtes Projekt nicht prüfen.

## Kosten

Was eine Lesung wirklich kostet, ist nicht gemessen. Gerechnet mit den Preisen vom Dezember 2026 (4 Dollar je Million Token hinein, 20 Dollar heraus) und der größten erlaubten Antwort sind es höchstens etwa 55 Cent, mit 30 Lesungen also höchstens etwa 17 Dollar am Tag. Wiederholt die Funktion einen Aufruf oder springt ein Ersatzmodell ein, kann es mehr werden. Gezählt wird jede Lesung, auch wenn sie nicht gelingt.

## Ausschalten

Das Secret `ANTHROPIC_API_KEY` löschen. Die App sagt dann wieder, dass Bilder noch nicht automatisch gelesen werden.

## Gut zu wissen

- Das Bild geht über Supabase an Anthropic. Redline speichert es dabei nicht. `claude-opus-5-6` verlangt aber, dass Anthropic Anfragen 30 Tage aufbewahren darf. Bei Zeichnungen echter Firmen vorher klären, ob das erlaubt ist.
- Der Browser verkleinert jedes Bild und entfernt dabei Zusatzdaten wie den Aufnahmeort.
- Die Funktion nimmt nur PNG und JPEG bis 5 MB und prüft den Inhalt, nicht den Dateinamen. PDFs muss die App vorher in ein Bild umwandeln.
- Von der Internetadresse eines Besuchers wird nur eine Prüfsumme gespeichert, die jeden Tag anders ist. Beim nächsten Aufruf nach einer Woche wird sie gelöscht. Wer sich ein Büro oder WLAN teilt, teilt sich auch das Limit.

## Für die Entwicklung

- `npm run app:test` prüft alles mit einer nachgemachten KI. `node --test tests/db/ai-readings.mjs` prüft die Limits an einer lokalen Supabase (`npx supabase start`).
