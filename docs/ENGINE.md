# Wie der vorhandene Code funktioniert

Technischer Hintergrund zum Lesen, Ableiten, Bauen und Rechnen. Bei Widerspruch gilt `SPEC.md`.

- Pfade gelten ab der Wurzel dieses Repos.
- Die Vorschau, hier `app.html` genannt, wurde durch die App in `index.html` ersetzt. Die alte Website liegt zum Vergleich in `site.html`.
- Der Abschnitt zum Lesen durch ein KI-Modell beschreibt die vorbereitete, noch abgeschaltete Funktion.

## 5. Der Weg einer Zeichnung

```
Bild/PDF → [1] vorbereiten → [2] lesen → [3] prüfen → [4] Abhängigkeiten → [5] 3D → [6] Ausfall → [7] Lösung
              fehlt            fehlt       lint() da     fehlt              adapter.js   sim.js       standby.js
                                           Editor: edit.js 
```

Zwischen allen Schritten liegt **ein** Datenformat, der **Zeichnungsgraph**. Schema: `app/drawing.schema.json`, Beispiele: `fixtures/*/graph.json`. Halte dich daran, dann bleiben die Teile austauschbar und einzeln testbar.

### Der Zeichnungsgraph kurz erklärt

- Koordinaten liegen auf einem Blatt von **1600 × 900**, Ursprung oben links. Ein Bild mit anderem Format wird eingepasst, nicht verzerrt.
- `equipment`: Maschinen mit `tag` (P-201), `type`, `name` und Mittelpunkt `x`, `y`. Erlaubte Typen und Anschlüsse stehen in `MASCHINENTYPEN.md`.
- `lines`: Leitungen mit Nennweite `dn`, `path` (nur waagrechte und senkrechte Stücke) und zwei Enden. Ein Ende ist entweder ein Anschluss `{tag, port}`, ein Abzweig `{line}` oder offen `{label}`.
- `main: true` bei Leitungen auf dem Weg des Produkts oder seiner Kühlung. Nur diese werden blau und nur für sie wird die Geschwindigkeit berechnet.
- `valves`: Handventile und Regelventile. Nur Ventile **mit `tag`** werden als mögliche Ausfallstelle gerechnet.
- `services`, `needs`, `stops`, `product`: die Abhängigkeiten, siehe Abschnitt 7.

### Was auf einer Zeichnung nicht steht

Das Modell darf diese Werte **nicht erfinden**. Die App setzt einen Standardwert, zeigt ihn als Annahme an und lässt ihn ändern.

| Angabe | Standard |
|---|---|
| Durchfluss `flow` in m³/h | so wählen, dass die engste Hauptleitung bei 60 % ihres Grenzwerts liegt, Hinweis „assumed“ |
| Leistung einer Maschine in ihrer Gruppe | allein: 1,1. Zu zweit: 0,6 je Maschine, wenn beide laufen. 1,1 je Maschine, wenn eine als Reserve (A/B) gedacht ist |
| Lebensdauer | aus `mtbf` je Maschinentyp |
| Grenzgeschwindigkeit | 3 m/s Flüssigkeit, 25 m/s Gas |

Ob zwei parallele Maschinen Reserve füreinander sind oder beide gebraucht werden, ist die wichtigste dieser Annahmen, denn sie verändert das Ergebnis. **Frag den Nutzer danach** („Can P-101A run the plant alone?“).

## 6. Schritt 2: Zeichnung lesen

**Empfehlung:** Bild an ein Claude-Modell mit Bildverständnis, Antwort als JSON nach dem Schema. Als Ausgangspunkt `claude-opus-5-6` für Genauigkeit, danach mit `claude-sonnet-5-6` vergleichen, was günstiger ist und reicht. Wie strukturierte Ausgaben, Bildgrößen und Preise aktuell funktionieren, bitte auf docs.claude.com nachlesen und nicht aus dem Gedächtnis bauen.

**Vorgehen, das ich zuerst testen würde**
1. **Überblick:** ganzes Blatt, nur Maschinen mit Tag, Typ und Mittelpunkt, dazu Titel und Legende.
2. **Leitungen:** dasselbe Bild plus die Liste aus Durchgang 1. Pro Leitung: Start, Ende, Flussrichtung (Pfeile), Nummer, DN, Eckpunkte.
3. **Ventile und Messstellen.**
4. **Gegenprobe:** `lint()` und eigene Regeln, z. B. Maschine ohne Leitung oder Pumpe ohne Ausgang. Die Fundstellen mit einem vergrößerten Ausschnitt noch einmal fragen.

Bei großen Blättern mit überlappenden Ausschnitten arbeiten und über die Tags zusammenführen.

**Bekannte Fallen**
- **Kreuzung oder Abzweig?** In diesen Zeichnungen gibt es keinen Punkt an Abzweigen. Eine Linie, die an einer anderen **endet**, ist ein Abzweig. Laufen beide durch, kreuzen sie sich nur. Fremde Zeichnungen nutzen oft Punkte oder Bögen.
- **Koordinaten aus Modellen sind ungenau.** Nur als Näherung verwenden: Enden auf den nächsten Anschluss ziehen, Ecken rechtwinklig machen. Verbindungen sind wichtiger als Pixel.
- **Anschlüsse:** Auf der Zeichnung steht nicht „port: cwi“. Der Anschluss folgt aus Maschinentyp, Seite des Symbols und Flussrichtung. Schreib dafür eine eigene Funktion, das Modell soll nur die Seite nennen.
- **Regelventile** haben auf den Testzeichnungen kein eigenes Tag. Ihre Nummer ergibt sich aus der Messstelle daneben: FIC 101 → FV-101.
- **Sicherheitsventile sind auf den Testzeichnungen nicht eingezeichnet**, obwohl `graph.json` sie bei den meisten Behältern mit `reliefValve: true` führt. Die Prüfung „Which vessel has no relief valve?“ lässt sich mit diesen Bildern also nicht testen. Aus dem Bild gelesen muss dort überall `false` stehen. Wer die Prüfung braucht, ergänzt zuerst das Symbol in `sheet.js` und erzeugt die Bilder neu.
- **Einzelne Leitungen ohne Nummer** auf den Testbildern, weil kein Platz war: L-202, L-103 (cooling), C-301 (pharma), E-1, O-502, Y-505, Y-506, G-503, O-511, W-501 (hydrogen). Dort eine Nummer vergeben. `score.mjs` vergleicht deshalb Verbindungen und keine Leitungsnummern.
- Maschinen mit `standby: true` stehen nicht auf den Bildern und zählen in der Bewertung nicht.
- **Unbekannte Symbole** nicht raten: als unsicher markieren und den Nutzer wählen lassen. Dafür gibt es den neutralen Typ `generic` (Kasten mit Anschlüssen links, rechts, oben).

**Messen statt schätzen:** `node app/score.mjs cooling ergebnis.json` zeigt, welche Maschinen und Verbindungen fehlen oder erfunden sind. Zu jeder Zeichnung gibt es eine saubere Fassung (`drawing.png`) und eine schiefe, verrauschte (`drawing-scan.jpg`). Die fünf Bilder haben denselben Zeichenstil, ein gutes Ergebnis sagt also noch wenig über fremde Pläne. Besorg früh zwei bis drei frei verwendbare P&IDs aus anderer Quelle.

## 7. Schritt 4: Abhängigkeiten

`sim.js` rechnet mit **Services**, z. B. Kühlwasser oder Druckluft.

- Ein Service hat **Gruppen hintereinander**. Die schwächste bestimmt, was ankommt.
- Maschinen in einer Gruppe stehen **nebeneinander**, ihre Leistungen addieren sich. 1 entspricht dem Bedarf der Anlage.
- `needs: { 'CH-101': ['cw'] }`: Der Kühler wird langsamer, wenn das Kühlwasser nachlässt.
- `stops`: Die Maschine fällt erst aus, wenn der Service ganz weg ist.
- `product`: der Service, der die Ausgabe der Anlage ist.
- `bypass: true` an einer Gruppe: Ihr Ausfall schadet nicht.
- `follows` an einem Service: Er hat keine eigenen Maschinen und verhält sich wie ein anderer. `upstream`: Er liefert nie mehr als ein anderer, oder als mehrere andere.
- `into` an einem Service: Er steht still, wenn alle genannten Services stillstehen, denn dann nimmt niemand mehr etwas ab.

Beispiel: `fixtures/cooling/graph.json`. Dort fällt P-201 aus, das Kühlwasser steht, beide Kühler schalten ab, damit fehlt den Servern die Kälte.

**Gebaut in `app/dependencies.js`:** `derive(graph)` liefert `{ graph, questions }`. Jede Leitung bekommt dabei ihren Service neu. Der ursprüngliche Vorschlag dafür:

**Vorschlag für die Ableitung**
1. Leitungen, die über Abzweige, Pumpen, Filter und Ventile zusammenhängen, bilden einen Service. An Wärmetauschern, Kühlern, Kolonnen und Reaktoren endet er, weil dort das Medium wechselt.
2. Vom Start zum Ziel in Flussrichtung gehen. Maschinen, die auf jedem Weg liegen, sind je eine eigene Gruppe. Maschinen auf parallelen Wegen kommen in dieselbe Gruppe. Kreisläufe vorher an einer Stelle aufschneiden, sonst findet man keinen Anfang.
3. Wechselt an einer Maschine das Medium, bekommt die Produktseite ein `needs` auf die andere Seite.
4. Das Modell darf Namen, `outputName`, `product` und die Erklärungen `why` vorschlagen. **Die Struktur prüft der Code:** Nimmt man eine Maschine heraus und es gibt keinen Weg mehr zum Ziel, muss auch `sim.solve` null ergeben. Wo beides nicht zusammenpasst, wird nachgefragt.
5. Der Nutzer bestätigt in einfachen Sätzen, z. B. „If P-201 stops, both chillers stop. Correct?“.

Prüfen kannst du das gegen `expected.json` (`rank` mit den Verlusten je Maschine).

## 8. Schritt 5 bis 7: vorhandener Code

```js
import { toPlant, lint } from './app/adapter.js';
import { suggestStandby } from './app/standby.js';
import * as sim from './src/engine/sim.js';

const problems = lint(graph);                        // [{ level: 'error'|'warn', where, text }]
const { plant, report } = toPlant(graph);            // report: Leitungen, die noch etwas berühren
sim.rank(plant);                                     // Schwachstellen, schlimmste zuerst
const sol = sim.solve(plant, new Set(['P-701']));    // sol.out = verbleibende Ausgabe, 0 bis 1
const red = sim.cascade(plant, 'P-701', sol);        // wann welche Leitung rot wird
const fix = suggestStandby(graph, 'P-701');          // { graph, tag } oder null
```

`app/plant-view.js` steuert die 3D-Bühne in der App, `app/build.js` baut die Anlage im Hintergrund. Die ausgearbeitete Fassung mit Bedienung, Beschriftungen und Rückkehr der Strömung steht in `src/lab.js` und `src/viewer.js`.

**Stolpersteine im bestehenden Code**
- `stage.load()` merkt sich Anlagen **nach `id`**. Jeder Import und jede korrigierte Fassung braucht eine neue `id`, sonst erscheint die alte Anlage. Importe nie `cooling`, `pharma`, `distillation` oder `hydrogen` nennen, sonst wird deren Schattendatei geladen.
- Alte Anlagen gibt `stage.drop()` wieder frei. `app/plant-view.js` ruft es beim Wechsel und beim Verlassen auf.
- Höchstens **127 Elemente** (Maschinen + Leitungen + Ventile) pro Anlage. Grenze ist die Zustandstextur mit 128 Spalten in `stage.js`. Die größte Beispielanlage hat 48. `lint()` weist mehr mit einer klaren Meldung ab. Wer mehr braucht, muss die Textur vergrößern (auch `W = 128 * 4` in `push()`).
- `sim.revive()` und `src/lab.js` stürzen ab, wenn es **keine Reservemaschine** gibt. Vorher prüfen, ob ein Element `fix` hat.
- `sim.bottleneck()` betrachtet nur die Leitung in `limitPipe`. Bei Importen fehlt das Feld. Nimm für Leitungen `sim.velocities()` und davon den höchsten Wert `use`.
- `sim.velocities()` kennt keine Dampfleitungen und behandelt sie wie Flüssigkeit. Dampfleitungen mit `vapour: true` überspringt bisher nur `src/sections/checks.js`, und `adapter.js` reicht das Feld nicht durch.
- Der Boden ist für etwa 34 × 24 m gebaut, dahinter verblasst er und es gibt keine Schatten mehr.
- `toPlant()` dauert bei verwinkelten Anlagen bis etwa 12 Sekunden (`cooling`), sonst meist unter 3. Läuft in der App im Web Worker mit Fortschrittsanzeige. `toPlant(graph, { gaps: [1.7] })` ist rund dreimal so schnell, mit etwas mehr Berührungen.
- `adapter.js` und `standby.js` sind Prototypen: Nur waagrechte und senkrechte Rohre, alle Maschinen stehen am Boden, Offene Enden gehen nach rechts aus der Anlage.
- `suggestStandby()` legt einen Vorschlag als Teile mit `standby: true` in den Graphen. `keepStandby()` übernimmt ihn fest, `dropStandby()` entfernt ihn. Immer nur ein Vorschlag gleichzeitig, denn `sim.revive()` beginnt bei der ersten Reservemaschine.
- `app/model.js` macht aus einem Graphen ein Modell für `sim.solve()` und `sim.rank()`, ohne etwas in 3D zu bauen.
- `suggestStandby()` liefert `null` für Ventile. Dort ist die Lösung eine Umgehung (Bypass), die fehlt noch.
- `app/build.js` baut jede Anlage der App in `app/build.worker.js` und vergibt jedes Mal eine neue `id`. `src/scene/worker.js` gehört nur noch zur alten Website.
- Weiche Schatten: Die vier Anlagen der alten Website haben fertige (`public/ao`). Für jede andere rechnet `src/scene/shade.js` sie im Bau-Worker grob nach (0,3 bis 1,5 Sekunden). Ohne sie wird die Anlage trotzdem gezeigt.
- Stützen unter den Rohren entstehen in `supports()` in `adapter.js`. Sie liegen in `plant.props`, nicht in `plant.eq`: Rechnung, Rangliste und Zeichnung kennen sie nicht. Sie belegen höchstens 6 der 127 Plätze und fallen weg, wenn keine frei sind.
- Wie nah die Kamera steht, rechnet `frame()` in `app/plant-view.js` aus. `view.dist` und `view.t` gelten nur noch für die alte Website.
- Alle WebGL-Tests liefen bisher ohne echte Grafikkarte. Auf echter Hardware prüfen.

## Der Editor (Aufgabe 4)

- `app/edit.js` enthält jede Änderung am Graphen als eigene Funktion ohne Oberfläche: Maschinen, Leitungen, Ventile, Typen, Namen. `check(graph, uncertain)` ergänzt `lint()` um Fälle, die `lint()` nicht sieht (siehe unten).
- `app/screens/check.js` ist der Bildschirm, `app/sheet-view.js` die Zeichnung darin, `app/sheet.js` zeichnet einen Graphen als P&ID ohne 3D. `app/work.js` merkt sich korrigierte Fassungen.
- `uncertain` ist eine Liste `{ where, text }`, `where` ist ein Tag oder eine Leitungsnummer. `read()` gibt sie schon zurück, bei den Beispielen ist sie leer.
- **Was `lint()` nicht meldet, `check()` aber schon:** Leitungsnummer oder Ventil-Tag doppelt, gleicher Name für Maschine und Leitung, Punkt oder nichts im Tag, Leitungen, die nur aneinander hängen, beide Enden offen, Start und Ziel am selben Anschluss, Pumpe ohne Zu- oder Ablauf, zu schwache Maschinen, leere Anlage. `buildPlant()` prüft nur mit `lint()`, ein Import sollte vorher durch `check()`.
