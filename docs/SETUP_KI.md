# Automatisches Lesen von Bildern einschalten

Dauert etwa 15 Minuten, unter Windows. Ohne diese Schritte läuft Redline normal weiter, nur Fotos und Scans werden nicht gelesen.

**Mit der echten KI und einem echten Supabase-Projekt ist das noch nie gelaufen.** Schritt 5 zeigt zum ersten Mal, wie gut es liest.

Du brauchst das Supabase-Projekt für Redline (`docs/SETUP_SUPABASE.md`, Schritt 1) und Node.js ab Version 22 von <https://nodejs.org>.

## 1. Schlüssel holen (3 Minuten)

1. Auf <https://platform.claude.com> anmelden und bei der Abrechnung nachsehen, dass das automatische Aufladen aus ist. Dann kann nie mehr als dein Guthaben verbraucht werden. Es gilt für Redline und Postflight zusammen.
2. Einen API-Schlüssel nur für Redline anlegen und kopieren. Er wird nur einmal angezeigt.
3. Im Supabase-Projekt **Edge Functions**, dann **Secrets** öffnen. Name `ANTHROPIC_API_KEY`, Wert der Schlüssel, speichern.

Der Schlüssel gehört nur dorthin, nie in eine Datei und nie in eine Variable, die mit `VITE_` beginnt.

## 2. Tabelle für die Limits (2 Minuten)

Im Supabase-Projekt den **Table Editor** öffnen. Steht dort schon `ai_readings`, weiter mit Schritt 3.

Sonst [diese Datei](https://github.com/consticons/redline-app/blob/main/supabase/migrations/20261223030000_ai_readings.sql) öffnen, den ganzen Inhalt kopieren, in Supabase im **SQL Editor** einfügen und **Run** klicken. Ohne die Tabelle liest die Funktion nichts, damit nie ungezählt Geld ausgegeben wird.

## 3. Redline herunterladen (2 Minuten)

Windows-Taste drücken, `cmd` tippen, Enter. In der **Eingabeaufforderung** (nicht PowerShell) nacheinander:

```
cd %USERPROFILE%\Downloads
curl -L -o redline.zip https://github.com/consticons/redline-app/archive/refs/heads/main.zip
tar -xf redline.zip
cd redline-app-main
```

## 4. Funktion hochladen (4 Minuten)

`DEIN-PROJEKT` ist der Teil vor `.supabase.co` in der Projekt-URL.

```
npx supabase login
npx supabase functions deploy read-drawing --use-api --remote=DEIN-PROJEKT
```

Fragen mit `y` und Enter bestätigen. Beim Anmelden öffnet sich der Browser. Zeigt er einen Code, tippst du ihn in der Eingabeaufforderung ein. Docker ist nicht nötig.

In der Liste der hochgeladenen Dateien müssen auch `drawing.schema.json` und `types.js` stehen. Fehlen sie, Docker Desktop starten und den zweiten Befehl ohne `--use-api` wiederholen. Dieser Schritt ist noch nie mit einem echten Projekt gelaufen.

## 5. Prüfen (bis zu 10 Minuten, läuft allein)

```
node scripts/ai-check.mjs https://DEIN-PROJEKT.supabase.co
```

Das Skript zeigt zuerst die höchstmöglichen Kosten und wartet auf Enter. Dann liest es die fünf Beispiele und vergleicht sie mit den richtigen Werten: Maschinen, Verbindungen, schwächste Stelle, Dauer und Kosten. Alles steht danach auch in `ki-pruefung.json`, bei einzelnen Beispielen mit deren Namen in der Datei.

Es hört auf, bevor 5 Dollar überschritten werden können. Weil es vorsichtig rechnet, passiert das schon ab etwa 2,50 Dollar, bei sehr langen Antworten also vor dem letzten Beispiel. Dann zeigt es den Befehl für den Rest. Der hat eine eigene Grenze von 5 Dollar, und die übrigen Lesungen von heute reichen dafür.

- Nur ein Beispiel: `skid` hinten anhängen. Es gibt `skid`, `cooling`, `pharma`, `distillation` und `hydrogen`.
- Ein ganzer Durchlauf verbraucht deine 5 Lesungen für heute. Für einen zweiten am selben Tag die Secrets `AI_READINGS_PER_VISITOR` und `AI_READINGS_PER_DAY` auf `20` setzen und danach wieder löschen.
- Geht etwas schief, sagt das Skript, woran es liegt. Den genauen Grund zeigt Supabase unter **Edge Functions**, `read-drawing`, **Logs**.

Danach, noch vor einem zweiten Durchlauf, einmal mit dem Handy ohne WLAN als Hotspot nur `skid` prüfen. In der Tabelle `ai_readings` muss eine weitere Zeile dazukommen. Kommt keine dazu, hält die Funktion alle Besucher für denselben.

## Ausschalten

Das Secret `ANTHROPIC_API_KEY` löschen.

## Einstellungen

Alle freiwillig, ebenfalls unter **Secrets**:

| Name | Bedeutung | ohne Angabe |
|---|---|---|
| `AI_READINGS_PER_DAY` | Lesungen aller Besucher pro Tag | 10 |
| `AI_READINGS_PER_VISITOR` | Lesungen pro Besucher und Tag | 5 |
| `AI_SECONDS` | so lange darf eine Lesung dauern. Im kostenlosen Tarif von Supabase höchstens etwa 140, im bezahlten 390 | 130 |
| `AI_MODEL` | das Modell. Bei teureren startet das Prüfskript nicht | `claude-opus-5-6` |

## Gut zu wissen

- **Kosten:** Gemessen ist noch nichts. Gerechnet mit den Preisen vom Dezember 2026 kostet eine Lesung höchstens etwa 1,01 Dollar, und höchstens etwa 2,51 Dollar, wenn ein Ersatzmodell einspringen muss. Bei 10 Lesungen sind das höchstens etwa 25 Dollar am Tag. Ein volles Blatt liegt geschätzt bei 45 bis 65 Cent. Gezählt wird jede Lesung, auch eine misslungene.
- **Daten:** Das Bild geht über Supabase an Anthropic, Redline speichert es dabei nicht. `claude-opus-5-6` verlangt, dass Anthropic Anfragen 30 Tage aufbewahren darf. Bei Zeichnungen echter Firmen vorher klären, ob das erlaubt ist.
- **Besucher:** Gespeichert wird nur eine Prüfsumme der Internetadresse, die jeden Tag anders ist. Wer sich ein WLAN teilt, teilt sich auch das Limit.
