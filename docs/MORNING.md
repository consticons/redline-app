# Guten Morgen

Stand: Nacht auf den 23. Dezember 2026, nach Aufgabe 1. Diese Datei wird in der Nacht weiter ergänzt.

## Was geht

- Die App hat eine Startseite, eine Auswahl mit fünf Beispielen und die Anlage in 3D.
- Klick auf eine Maschine oder auf die Liste: Sie fällt aus, der Ausfall läuft rot durch die Rohre, die Anzeige fällt.
- „Show the drawing“ klappt die Anlage in die Zeichnung zurück.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen.

## Was noch nicht geht

- Das Einlesen einer Zeichnung wird noch nicht gezeigt.
- Der Regler zwischen Zeichnung und Anlage fehlt, es gibt nur einen Knopf.
- Die Lösung mit der Reservemaschine fehlt.
- Hochladen, Korrigieren, Anmelden und Speichern fehlen.
- „Data center cooling“ braucht zum Aufbauen etwa 12 bis 14 Sekunden.

## Nicht geprüft

- Geschwindigkeit und Aussehen auf einer echten Grafikkarte, andere Browser als Chromium, echte Telefone.

## Annahmen

Alle Entscheidungen stehen in `docs/DECISIONS.md`. Die wichtigste: Knöpfe für Hochladen und Anmelden erscheinen erst, wenn sie funktionieren.

## Was du entscheiden solltest

Bisher nichts Dringendes.
