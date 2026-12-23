# Guten Morgen

Stand: 23. Dezember 2026, 17:30 Uhr, Endstand für heute. Alle zehn Aufgaben aus `docs/TASKS.md` und die Nacharbeit des Tages sind in `claude/night`. Der letzte volle Testlauf hat keinen Fehler: 148 Tests im Browser bestanden, 6 absichtlich ausgelassen.

## Was geht

Die ganze Geschichte läuft mit allen fünf Beispielen:

1. Beispiel wählen. Die Zeichnung erscheint, Maschinen und Leitungen werden nacheinander markiert, Zähler laufen mit.
2. Die Zeichnung klappt zur Anlage in 3D auf, mit Rohrstützen und weichen Schatten. Mit dem Regler „Drawing / Plant“ kommst du jederzeit hin und zurück.
3. „Stop the weakest point“ oder ein Klick auf eine Maschine: Der Ausfall läuft rot durch die Rohre, die Anzeige fällt. Schilder sagen, warum eine Maschine steht. Auf der flachen Zeichnung ist die ausgefallene Maschine rot umrandet, alles, was mit ihr steht, ist rot hinterlegt.
4. „Add a standby …“: Eine Reservemaschine erscheint, die Strömung kommt blau zurück, die Anzeige steht wieder auf 100 %.

Das geht auch für andere Maschinen und nacheinander für mehrere.

Es können auch mehrere Teile gleichzeitig ausfallen: Nach dem ersten Ausfall auf „Stop another too“ klicken, dann auf die nächste Maschine. Redline bietet die Reservemaschinen nacheinander an und sagt, was noch fehlt. Probier es mit „Data center cooling“ und beiden Kühlern (CH-101 und CH-102).

Was wovon abhängt, leitet die App jetzt selbst aus der Zeichnung ab, auch für Tanks. Jede Maschine, die stehen bleibt, sagt warum. Die Ergebnisse stimmen mit den vorbereiteten Werten überein, nur Tanks und Behälter zählen jetzt mit.

Oben rechts öffnet „Check the drawing“ den Editor. Dort kannst du Maschinen, Leitungen und Ventile ändern, hinzufügen, verschieben und löschen, alles mit „Undo“. Rechts steht, was falsch oder unsicher ist, und was Redline nur annimmt. Jeder offene Punkt hat eigene Antworten, zum Beispiel „Turn it around“, und „Next: …“ führt zum nächsten. Leitungen kannst du mit Maus oder Finger ziehen und die Zeichnung vergrößern. „Build the plant“ baut die korrigierte Anlage. Probier es so: „Heating skid“ öffnen, „Check the drawing“, F-701B anklicken und löschen, dann die zwei offenen Leitungen löschen und bauen.

Eigene Zeichnungen: Auf „Upload your drawing“ eine PDF-, SVG- oder JSON-Datei hineinziehen. Redline liest sie im Browser, markiert alles auf deiner Zeichnung und öffnet dann den Prüfschritt mit dem, was unsicher ist. **Beantworte die Fragen im Prüfschritt, sie ändern die Zahlen**, zum Beispiel wie viele gleiche Pumpen nötig sind. Was Redline nur annimmt, hat einen Rahmen, deine Antwort ist ausgefüllt. Zum Ausprobieren liegen Pläne in `tests/plans/`, zum Beispiel `osmosis.pdf` und `brew-water.svg`. „Download as a JSON file“ in der Anlage speichert sie als Datei, die du wieder hochladen kannst.

„Save“ rechts in der Anlage speichert sie, ohne Konto in deinem Browser. Gespeicherte Anlagen und offene Korrekturen stehen unter „Your plants“ bei den Beispielen, auch nachdem der Tab zu war.

Am Handy verschiebst du eine Maschine im Editor so: antippen, dann mit dem Finger ziehen. Kann ein Browser kein 3D oder bricht die 3D-Ansicht ab, erscheint eine klare Meldung mit einem Ausweg.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen. Am schnellsten geht „Heating skid“.

Es ist nichts veröffentlicht. Der Workflow „Publish test version“ passt zum fertigen Stand, gestartet wurde er nicht. Ich habe den Stand aber so ausprobiert, wie er veröffentlicht wäre, unter `/redline-app/` auf einem einfachen Server. Er läuft dort mit allen Dateien. Vor dem ersten Start musst du auf GitHub unter „Settings“, „Pages“ als Quelle „GitHub Actions“ wählen. Danach kann jeder mit der Adresse die App sehen.

## Was noch nicht geht

- Eigene Zeichnungen lesen klappt nur bei einfachen Plänen mit echten Linien und Texten, bis etwa 15 Maschinen. Bei größeren oder ungewöhnlichen Plänen kommt eine klare Meldung, oder du musst mehr korrigieren.
- Das Hochladen wurde in fünfzehn Prüfrunden mit neuen erfundenen Plänen geprüft. Die ersten dreizehn fanden jeweils noch etwas, das falsch gelesen und nicht als unsicher gezeigt wurde, oder einen Rückschritt. Die vierzehnte fand nichts mehr, das still falsch war. Die fünfzehnte prüfte in Striche zerlegte Pläne und fand zwei kleinere Fehler. Beide sind behoben, aber nicht noch einmal unabhängig geprüft. Bei den ganzen Plänen der letzten Runden gab es zu fast jedem Fehler eine Rückfrage. Schwach sind Wärmetauscher mit vier Leitungen: Von 276 absichtlich schwierigen Einzelzeichnungen sind noch 9 still falsch (vorher 107), dafür fragt Redline öfter nach, auch wenn es richtig gelesen hat. Lies diese Rückfrage genau, die erste Vermutung stimmt dort oft nicht. Eine echte Kundenzeichnung wurde nie getestet.
- Gut gelesen werden: Rechtecke, Kreise und Behälter mit Kennzeichen wie P-101, Leitungen mit Pfeilen, auch farbig, schräg oder gestrichelt, Regelventile, gekreuzte Leitungen, gedrehte PDF-Seiten, Kennzeichen in Rahmen neben der Maschine, Größen in Leitungsnummern wie 65-PP-108, Flansche, Rückschlagventile und Pfeile zu anderen Blättern, auch wenn ein CAD-Programm Kreise, Behälter und Pfeile in einzelne Striche zerlegt hat. Echte CAD-Dateien wurden nicht getestet. Bei einer PDF mit mehreren Seiten wählst du die Seite aus. Nicht gelesen werden: Symbole ohne Umriss, zum Beispiel ein Plattenkühler nur aus parallelen Strichen, Schrift als Linien, eine Anlage über mehrere Seiten, Fotos und Scans.
- Anmelden: fertig gebaut, aber ausgeblendet, weil noch kein Supabase-Projekt verbunden ist. Einschalten mit `docs/SETUP_SUPABASE.md`. Geprüft ist es nur mit einem lokalen Supabase. Abmelden wartet jetzt, bis alles gespeichert oder gelöscht ist, und sagt vorher, was sonst verloren ginge.
- Für Ventile, für die Destillationskolonne und für ihren Sumpftank (T-403) gibt es keine automatische Lösung. Die App sagt das.
- Fotos und Scans automatisch lesen: Das ist vorbereitet, aber noch ausgeschaltet. Mit `docs/SETUP_KI.md` schaltest du es unter Windows ein, geplant sind etwa 15 Minuten. Der letzte Schritt ist ein Befehl, der alle fünf Beispiele liest und Qualität, Dauer und Kosten zeigt. Er rechnet vorsichtig und hört ab etwa 0,70 Dollar auf, vielleicht also vor dem fünften Beispiel. Dann zeigt er den Befehl für den Rest, der wieder eine eigene Grenze von 2 Dollar hat. Im kostenlosen Supabase-Tarif endet eine Lesung nach 130 Sekunden. Eine lange Antwort kann daran scheitern und kostet trotzdem Geld. Ohne andere Einstellung sind 10 Lesungen pro Tag erlaubt.
- In vollen Anlagen haben nicht alle Maschinen ein Schild, sonst sieht man die Anlage nicht mehr. Am Laptop erscheint es, wenn du auf die Maschine zeigst. Am Handy steht nach einem Ausfall „… more machines stand still“ in der Leiste, „Why“ öffnet die Liste mit allen Gründen.
- In einer hochgeladenen Zeichnung lassen sich unter „Original“ manche Leitungen nicht ziehen. Der Editor sagt es, unter „Corrected“ geht es.
- In kleinen Fenstern stehen Schilder in 3D noch dicht am Namen der Anlage und über anderen Maschinen.
- Bei eigenen Plänen mit Rücklaufrohren kannst du den Zahlen noch nicht blind trauen. Manchmal wirkt eine Pumpe zu harmlos. Auch wenn Dampf oder Kühlwasser durch mehrere Wärmetauscher hintereinander läuft, ist der Verlust zu klein.

## Nicht geprüft

- Echte Pläne von Firmen. Alle Testpläne sind erfunden. Bitte probiere zwei oder drei echte aus.
- Das Lesen mit der echten KI. Alles ist nur mit nachgemachten Antworten getestet. Wie gut, wie schnell und wie teuer es ist, zeigt erst der erste Versuch mit Schlüssel.
- Geschwindigkeit und Aussehen auf einer echten Grafikkarte, andere Browser als Chromium, echte Telefone.

## Annahmen

Alle Entscheidungen stehen in `docs/DECISIONS.md`. Die wichtigsten:

- Das Einlesen der Beispiele ist eine Vorführung. Die Ergebnisse sind von Hand vorbereitet, und das steht auch dabei.
- Eine Reservemaschine ist so stark wie die, die sie ersetzt.
- Der Knopf zum Anmelden erscheint erst, wenn er funktioniert.
- Fehlt auf einem Plan die Rohrgröße, nimmt Redline DN 80 an. Fehlt ein Pfeil, ist die Richtung geraten. Beides steht im Prüfschritt.
- Die Anlage wird im Konto gespeichert, die Zeichnung nur mit Häkchen. Ohne Häkchen bleibt sie im Browser, bis man sich abmeldet.

## Was du entscheiden solltest

- Fällt ein Tank aus, steht die Anlage sofort. In echt reicht ein voller Tank noch eine Weile, und nicht jeder Tank ist unverzichtbar. Ist dir das so recht?
- Eine Reservemaschine zählt jetzt nur, wenn eine Partnermaschine steht oder schlechter läuft. Ein dritter Kühler ersetzt also keinen Kühlturm mehr. Das ist vorsichtiger gerechnet als vorher. Passt das so?
- Ist das Einlesen mit fünf Sekunden richtig, oder soll es kürzer sein? Man kann es überspringen.
- Willst du das automatische Lesen einschalten? Es kostet Geld pro Zeichnung, nach meiner Rechnung höchstens etwa 55 Cent, und die Bilder gehen an Anthropic, das sie 30 Tage aufbewahren darf. Für Zeichnungen echter Firmen ist das vorher zu klären.
- Willst du die Testversion veröffentlichen? Das machst nur du, mit dem Workflow.
- Kessel, Gasmotoren und Fackeln kennt Redline noch nicht. Ein Kessel wird als Wärmetauscher gezeigt, der Rest als unbekannte Maschine. Welche Maschinenarten sollen als Nächstes dazukommen?
