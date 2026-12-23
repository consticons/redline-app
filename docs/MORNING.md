# Guten Morgen

Stand: Nacht auf den 23. Dezember 2026, nach Aufgabe 2. Diese Datei wird in der Nacht weiter ergänzt.

## Was geht

Die ganze Geschichte läuft mit allen fünf Beispielen:

1. Beispiel wählen. Die Zeichnung erscheint, Maschinen und Leitungen werden nacheinander markiert, Zähler laufen mit.
2. Die Zeichnung klappt zur Anlage in 3D auf. Mit dem Regler „Drawing / Plant“ kommst du jederzeit hin und zurück.
3. „Stop the weakest point“ oder ein Klick auf eine Maschine: Der Ausfall läuft rot durch die Rohre, die Anzeige fällt.
4. „Add a standby …“: Eine Reservemaschine erscheint, die Strömung kommt blau zurück, die Anzeige steht wieder auf 100 %.

Das geht auch für andere Maschinen und nacheinander für mehrere.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen. Am schnellsten geht „Heating skid“.

## Was noch nicht geht

- Eigene Zeichnungen hochladen, Ergebnisse korrigieren, anmelden und speichern.
- Für Ventile und für die Destillationskolonne gibt es keine automatische Lösung. Die App sagt das.
- Fällt ein Tank aus, ändert sich nichts, weil die Beispieldaten dazu nichts sagen. Die App sagt auch das.

## Nicht geprüft

- Geschwindigkeit und Aussehen auf einer echten Grafikkarte, andere Browser als Chromium, echte Telefone.

## Annahmen

Alle Entscheidungen stehen in `docs/DECISIONS.md`. Die wichtigsten:

- Das Einlesen der Beispiele ist eine Vorführung. Die Ergebnisse sind von Hand vorbereitet, und das steht auch dabei.
- Eine Reservemaschine ist so stark wie die, die sie ersetzt.
- Knöpfe für Hochladen und Anmelden erscheinen erst, wenn sie funktionieren.

## Was du entscheiden solltest

- Eine Reservemaschine hilft im Modell der ganzen Gruppe. Mit einem dritten Kühler verkraftet die Anlage deshalb auch den Ausfall eines Kühlturms. Das ist großzügig gerechnet. Soll die Reserve nur zählen, wenn ihre Partnermaschine steht?
- Ist das Einlesen mit fünf Sekunden richtig, oder soll es kürzer sein? Man kann es überspringen.
